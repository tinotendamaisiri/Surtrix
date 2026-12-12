// Phone alerts (#129): the Cloud Functions' work, run against the Firestore emulator with the
// Admin SDK (as the functions run) and a stand in for Twilio, so no WhatsApp message is sent.
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { deleteApp, getFirestore, initializeApp, Timestamp } from '../functions/src/admin.ts'
import { alertForQuestion, answerByText, type Sender } from '../functions/src/alerts.ts'
import { REPLY_WORDS, refFor } from '../functions/src/alertRules.ts'

const PROJECT = 'demo-surtrix-phone-alerts-server'
const app = initializeApp({ projectId: PROJECT }, 'phone-alerts-test')
const db = getFirestore(app)
const NOW = Date.UTC(2026, 10, 29, 15)
const SITE = 'https://surtrix.tech'

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run through npm test, which starts the Firestore emulator.')
})

afterAll(async () => {
  await deleteApp(app)
})

async function clear() {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' })
}

const question = (skillId = 'skill-1') => ({
  learnerId: 'learner-1',
  skillId,
  skillTitle: 'Light an LED',
  stepId: 'step-2',
  stepNumber: 2,
  stepTitle: 'Add the resistor',
  stepInstruction: 'Put the resistor in.',
  question: 'Is the resistor in the right row?',
  origin: 'learner',
  judgeSaid: null,
  status: 'open',
  createdAt: Timestamp.fromMillis(NOW),
})

beforeEach(async () => {
  await clear()
  await db.doc('settings/phoneAlerts').set({ on: true, demoExpertId: 'expert-1' })
  await db.doc('experts/expert-1').set({ name: 'Ada' })
  await db.doc('expertPhones/expert-1').set({ phone: '+15550000001', updatedAt: Timestamp.fromMillis(NOW) })
  await db.doc('skills/skill-1').set({ title: 'Light an LED', creatorId: 'expert-1', stepCount: 2, published: true })
  await db.doc('skills/skill-1/steps/step-2').set({ number: 2, title: 'Add the resistor' })
  await db.doc('skills/sample-led').set({ title: 'Light an LED with a resistor', creatorId: 'surtrix', stepCount: 4 })
  await db.doc('skills/sample-led/steps/step-2').set({ number: 2, title: 'Add the resistor' })
  await db.doc('skills/learner-skill').set({ title: 'Mine', creatorId: 'learner-1', stepCount: 1 })
  await db.doc('skills/learner-skill/steps/step-2').set({ number: 2, title: 'Mine too' })
  await db.doc('skills/draft').set({ title: 'Not yet', creatorId: 'expert-1', stepCount: 2 })
  await db.doc('skills/draft/steps/step-2').set({ number: 2, title: 'Hidden' })
  await db.doc('questions/q-1').set(question())
})

function sender(): Sender & { mock: { calls: unknown[][] } } {
  return vi.fn(async () => 'SM1') as never
}

async function alert(questionId = 'q-1', data: Record<string, unknown> = question(), send = sender(), nowMs = NOW) {
  return { outcome: await alertForQuestion(db, questionId, data, { nowMs, send, siteUrl: SITE }), send }
}

describe('texting the expert about a new question', () => {
  test("texts the skill's expert once, with the question and its link", async () => {
    const { outcome, send } = await alert()
    expect(outcome).toBe('sent')
    expect(send.mock.calls).toHaveLength(1)
    const [to, body] = send.mock.calls[0] as [string, string]
    expect(to).toBe('+15550000001')
    expect(body).toContain('"Is the resistor in the right row?"')
    expect(body).toContain(`${SITE}/#expert/q/q-1`)
    expect((await db.doc('alerts/q-1').get()).data()).toMatchObject({ status: 'sent', sid: 'SM1', expertId: 'expert-1', ref: refFor('q-1') })
    // The same question again (a trigger delivered twice): no second text.
    const again = await alert()
    expect(again.outcome).toBe('already')
    expect(again.send.mock.calls).toHaveLength(0)
  })

  test('texts nobody when the switch is off, the expert is on the dashboard, or saved no number', async () => {
    await db.doc('settings/phoneAlerts').set({ on: false, demoExpertId: 'expert-1' })
    expect((await alert()).outcome).toBe('off')
    await db.doc('settings/phoneAlerts').set({ on: true, demoExpertId: 'expert-1' })
    await db.doc('expertPresence/expert-1').set({ lastActiveAt: Timestamp.fromMillis(NOW - 60_000) })
    expect((await alert()).outcome).toBe('active')
    await db.doc('expertPresence/expert-1').set({ lastActiveAt: Timestamp.fromMillis(NOW - 3 * 60_000) })
    await db.doc('expertPhones/expert-1').delete()
    expect((await alert()).outcome).toBe('no-phone')
  })

  test("a learner's own skill has no expert to text; the demo skill texts the expert the switch names", async () => {
    expect((await alert('q-2', question('learner-skill'))).outcome).toBe('no-expert')
    expect((await alert('q-3', question('sample-led'))).outcome).toBe('sent')
  })

  test("the text names the skill and step as saved, never the question's own words for them", async () => {
    const { send } = await alert('q-1', { ...question(), skillTitle: 'Call +1 555 FAKE now', stepTitle: 'Free prize', stepNumber: 9 })
    const [, body] = send.mock.calls[0] as [string, string]
    expect(body).toContain('"Light an LED", step 2: Add the resistor.')
    expect(body).not.toMatch(/FAKE|prize|step 9/)
  })

  test("a skill or step that does not exist, or that the learner can not open, texts nobody", async () => {
    expect((await alert('q-4', question('no-such-skill'))).outcome).toBe('no-skill')
    expect((await alert('q-5', { ...question(), stepId: 'step-9' })).outcome).toBe('no-skill')
    // An expert's unpublished draft: only its creator can open it, not this learner.
    expect((await alert('q-6', question('draft'))).outcome).toBe('no-skill')
  })

  test("at most 3 texts a learner's questions cause in a day", async () => {
    for (const id of ['a1', 'a2', 'a3']) expect((await alert(id)).outcome).toBe('sent')
    expect((await alert('a4')).outcome).toBe('limit')
    expect((await alert('a5', { ...question(), learnerId: 'learner-2' })).outcome).toBe('sent')
  })

  test('at most 20 texts an expert a day', async () => {
    await db.doc('alertCounts/expert-1').set({ day: Math.floor(NOW / 86_400_000), count: 20 })
    const { outcome, send } = await alert()
    expect(outcome).toBe('limit')
    expect(send.mock.calls).toHaveLength(0)
  })

  test('a refused text is recorded and not tried again', async () => {
    const failing = vi.fn(async () => {
      throw new Error('The number is unverified.')
    })
    expect((await alert('q-1', question(), failing)).outcome).toBe('failed')
    expect((await db.doc('alerts/q-1').get()).get('status')).toBe('failed')
    expect((await alert()).outcome).toBe('already')
  })
})

describe("saving the expert's reply by text", () => {
  test('saves the reply on the question and as a saved answer, as the dashboard does', async () => {
    await alert()
    const words = await answerByText(db, { from: '+1 555 000 0001', body: 'Move it one row down.' }, NOW + 60_000)
    expect(words).toBe(REPLY_WORDS.sent)
    const answered = (await db.doc('questions/q-1').get()).data()!
    expect(answered.status).toBe('answered')
    expect(answered.reply).toMatchObject({ text: 'Move it one row down.', expertId: 'expert-1', expertName: 'Ada' })
    expect(answered.reply.answeredAt).toBeInstanceOf(Timestamp)
    const saved = (await db.doc('skills/skill-1/steps/step-2/answers/q-1').get()).data()!
    expect(saved).toMatchObject({ questionId: 'q-1', question: 'Is the resistor in the right row?', answer: 'Move it one row down.', expertId: 'expert-1', expertName: 'Ada' })
    // Again: nothing open is left.
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: 'Also check the LED.' }, NOW + 120_000)).toBe(REPLY_WORDS.nothingOpen)
  })

  test('with several open, a reply needs its reference; an answered one is not answered again', async () => {
    await db.doc('questions/q-2').set(question())
    await alert('q-1')
    await alert('q-2', question(), sender(), NOW + 1000)
    // No reference with two open: the expert is asked which, and nothing is saved.
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: 'Which one is this for?' }, NOW + 30_000)).toBe(REPLY_WORDS.whichOne)
    expect((await db.doc('questions/q-1').get()).get('status')).toBe('open')
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: `#${refFor('q-1')} First one.` }, NOW + 60_000)).toBe(REPLY_WORDS.sent)
    expect((await db.doc('questions/q-1').get()).get('reply.text')).toBe('First one.')
    expect((await db.doc('questions/q-2').get()).get('status')).toBe('open')
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: `#${refFor('q-1')} Again.` }, NOW + 90_000)).toBe(REPLY_WORDS.alreadyAnswered)
    // No reference with one open left: that one.
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: 'Second one.' }, NOW + 120_000)).toBe(REPLY_WORDS.sent)
    expect((await db.doc('questions/q-2').get()).get('reply.text')).toBe('Second one.')
  })

  test("a reference no text carried is part of the answer, and a Yes is an answer", async () => {
    await alert()
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: '#step 3 is wrong, use row 10.' }, NOW + 60_000)).toBe(REPLY_WORDS.sent)
    expect((await db.doc('questions/q-1').get()).get('reply.text')).toBe('#step 3 is wrong, use row 10.')
    await db.doc('questions/q-7').set(question())
    await alert('q-7', question(), sender(), NOW + 61_000)
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: 'Yes' }, NOW + 90_000)).toBe(REPLY_WORDS.sent)
    expect((await db.doc('questions/q-7').get()).get('reply.text')).toBe('Yes')
  })

  test('a question whose step id is not a step texts nobody', async () => {
    expect((await alert('q-8', { ...question(), stepId: 'step-2/answers/x' })).outcome).toBe('no-skill')
  })

  test('the word Surtrix Tech starts the WhatsApp window and is never an answer; a photo reply is not saved', async () => {
    await alert()
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: ' surtrix. ' }, NOW + 10_000)).toBe(REPLY_WORDS.ready)
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: 'Row 10, see photo', photos: 1 }, NOW + 20_000)).toBe(REPLY_WORDS.photo)
    expect((await db.doc('questions/q-1').get()).get('status')).toBe('open')
  })

  test("Twilio's opt out words and a number no expert saved get no answer and no text back", async () => {
    await alert()
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: 'STOP' }, NOW)).toBeNull()
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: 'join silver-otter' }, NOW)).toBeNull()
    expect(await answerByText(db, { from: 'whatsapp:+15559999999', body: 'Hello' }, NOW)).toBeNull()
    expect((await db.doc('questions/q-1').get()).get('status')).toBe('open')
  })

  test('an empty or too long reply changes nothing', async () => {
    await alert()
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: '   ' }, NOW)).toBe(REPLY_WORDS.empty)
    expect(await answerByText(db, { from: 'whatsapp:+15550000001', body: 'x'.repeat(2001) }, NOW)).toBe(REPLY_WORDS.tooLong)
    expect((await db.doc('questions/q-1').get()).get('status')).toBe('open')
  })
})
