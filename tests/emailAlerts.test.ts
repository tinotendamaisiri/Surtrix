// Email alerts (#135): what the expert's email says, and the function that queues it, run
// against the Firestore emulator with the Admin SDK (as the function runs). No email is sent:
// the Trigger Email extension, which would send it, does not run in the tests.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { deleteApp, getFirestore, initializeApp, Timestamp } from '../functions/src/admin.ts'
import { emailForQuestion } from '../functions/src/emailAlerts.ts'
import { EMAIL_PHOTO_ID, emailHtml, emailSubject, emailText, MOST_EMAIL_PHOTO_BYTES, type EmailQuestion } from '../functions/src/emailRules.ts'

const sample: EmailQuestion = {
  skillTitle: 'Light an LED',
  stepNumber: 2,
  stepTitle: 'Add the resistor',
  question: 'Is the resistor in the right row?',
  link: 'https://surtrix.tech/#expert/q/q-1',
  hasPhoto: true,
}

describe("the expert's email (#135)", () => {
  test('says the skill, step and question, and links to the question', () => {
    expect(emailSubject(sample)).toBe('Surtrix Tech: a learner needs help with Light an LED, step 2')
    expect(emailText(sample)).toBe(
      'A learner needs help with Light an LED, step 2: Add the resistor.\n\nThey asked: "Is the resistor in the right row?"\n\nTheir bench photo is attached.\n\nAnswer this question: https://surtrix.tech/#expert/q/q-1',
    )
    const html = emailHtml(sample)
    expect(html).toContain(`src="cid:${EMAIL_PHOTO_ID}"`)
    expect(html).toContain('href="https://surtrix.tech/#expert/q/q-1"')
    expect(html).toContain('>Answer this question</a>')
    for (const words of [emailSubject(sample), emailText(sample), html]) expect(words).not.toMatch(/[\u2013\u2014]/)
  })

  test("a learner's words can not add markup or links to the email", () => {
    const html = emailHtml({ ...sample, question: '<a href="https://evil.example">click</a> & "more"', skillTitle: '<b>x</b>' })
    expect(html).not.toContain('<a href="https://evil.example">')
    expect(html).toContain('&lt;a href=&quot;https://evil.example&quot;&gt;click&lt;/a&gt; &amp; &quot;more&quot;')
    expect(html).not.toContain('<b>x</b>')
  })

  test('without a photo it says the photo is on the dashboard', () => {
    expect(emailHtml({ ...sample, hasPhoto: false })).not.toContain('cid:')
    expect(emailText({ ...sample, hasPhoto: false })).toContain('Their bench photo is on the dashboard.')
  })
})

const PROJECT = 'demo-surtrix-email-alerts'
const app = initializeApp({ projectId: PROJECT }, 'email-alerts-test')
const db = getFirestore(app)
const NOW = Date.UTC(2026, 10, 29, 20)
const SITE = 'https://surtrix.tech'
const emails: Record<string, string> = { 'expert-1': 'ada@example.com' }
const emailOf = async (userId: string) => emails[userId] ?? null

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run through npm test, which starts the Firestore emulator.')
})

afterAll(async () => {
  await deleteApp(app)
})

const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const question = (changes: Record<string, unknown> = {}) => ({
  learnerId: 'learner-1',
  skillId: 'skill-1',
  skillTitle: 'Whatever the learner typed',
  stepId: 'step-2',
  stepNumber: 9,
  stepTitle: 'Also typed',
  stepInstruction: 'Put it in.',
  question: 'Is the resistor in the right row?',
  frame: photo,
  origin: 'learner',
  judgeSaid: null,
  status: 'open',
  createdAt: Timestamp.fromMillis(NOW),
  ...changes,
})

beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' })
  await db.doc('settings/emailAlerts').set({ on: true, demoExpertId: 'expert-1' })
  await db.doc('experts/expert-1').set({ name: 'Ada' })
  await db.doc('experts/expert-2').set({ name: 'No Email' })
  await db.doc('skills/skill-1').set({ title: 'Light an LED', creatorId: 'expert-1', stepCount: 2, published: true })
  await db.doc('skills/skill-1/steps/step-2').set({ number: 2, title: 'Add the resistor' })
  await db.doc('skills/sample-led').set({ title: 'Light an LED with a resistor', creatorId: 'surtrix', stepCount: 4 })
  await db.doc('skills/sample-led/steps/step-2').set({ number: 2, title: 'Add the resistor' })
  await db.doc('skills/skill-2').set({ title: 'No email', creatorId: 'expert-2', stepCount: 2, published: true })
  await db.doc('skills/skill-2/steps/step-2').set({ number: 2, title: 'Step' })
})

const email = (questionId = 'q-1', data: Record<string, unknown> = question(), nowMs = NOW) =>
  emailForQuestion(db, questionId, data, { nowMs, siteUrl: SITE, emailOf })

describe('emailing the expert about a new question (#135)', () => {
  test("queues one email to the skill's expert, with the saved titles, the photo and the link", async () => {
    expect(await email()).toBe('queued')
    const mail = (await db.doc('mail/q-1').get()).data()!
    expect(mail.to).toBe('ada@example.com')
    expect(mail.message.subject).toBe('Surtrix Tech: a learner needs help with Light an LED, step 2')
    expect(mail.message.text).toContain('"Is the resistor in the right row?"')
    expect(mail.message.text).toContain(`${SITE}/#expert/q/q-1`)
    expect(mail.message.text).not.toMatch(/Whatever the learner typed|Also typed|step 9/)
    expect(mail.message.attachments).toEqual([
      { filename: 'bench-photo.jpg', content: photo.toString('base64'), encoding: 'base64', contentType: 'image/jpeg', cid: EMAIL_PHOTO_ID },
    ])
    expect((await db.doc('emailAlerts/q-1').get()).get('status')).toBe('queued')
    // Deleted by the TTL policy on mail.expireAt a day later: it holds the address and photo.
    expect((mail.expireAt as InstanceType<typeof Timestamp>).toMillis()).toBe(NOW + 24 * 60 * 60 * 1000)
  })

  test("the email shows the learner's question without their request phrase (#141)", async () => {
    expect(await email('q-10', question({ question: 'ask the expert if I can use pliers' }))).toBe('queued')
    const mail = (await db.doc('mail/q-10').get()).data()!
    expect(mail.message.text).toContain('They asked: "Can I use pliers?"')
    expect(mail.message.html).toContain('&ldquo;Can I use pliers?&rdquo;')
    expect(mail.message.text).not.toContain('ask the expert')
  })

  test('at most one email per question, even when the trigger comes twice', async () => {
    expect(await email()).toBe('queued')
    expect(await email()).toBe('already')
  })

  test('nobody is emailed when the switch is off or the expert was on the dashboard in the last 2 minutes', async () => {
    await db.doc('settings/emailAlerts').set({ on: false, demoExpertId: 'expert-1' })
    expect(await email()).toBe('off')
    await db.doc('settings/emailAlerts').set({ on: true, demoExpertId: 'expert-1' })
    await db.doc('expertPresence/expert-1').set({ lastActiveAt: Timestamp.fromMillis(NOW - 90_000) })
    expect(await email()).toBe('active')
    await db.doc('expertPresence/expert-1').set({ lastActiveAt: Timestamp.fromMillis(NOW - 3 * 60_000) })
    expect(await email()).toBe('queued')
    expect((await db.doc('mail/q-1').get()).exists).toBe(true)
  })

  test('the demo skill emails the expert the switch names; an expert with no address, or a skill the learner can not open, nobody', async () => {
    expect(await email('q-2', question({ skillId: 'sample-led' }))).toBe('queued')
    expect(await email('q-3', question({ skillId: 'skill-2' }))).toBe('no-email')
    expect(await email('q-4', question({ skillId: 'no-such-skill' }))).toBe('no-skill')
    expect((await db.doc('mail/q-3').get()).exists).toBe(false)
  })

  test('a photo too large for one mail document is left out, and the email says where it is', async () => {
    const big = Buffer.alloc(MOST_EMAIL_PHOTO_BYTES + 1, 1)
    expect(await email('q-5', question({ frame: big }))).toBe('queued')
    const mail = (await db.doc('mail/q-5').get()).data()!
    expect(mail.message.attachments).toBeUndefined()
    expect(mail.message.text).toContain('Their bench photo is on the dashboard.')
  })

  test('a photo that is not a JPEG is not attached', async () => {
    expect(await email('q-6', question({ frame: Buffer.from('<svg onload=x>') }))).toBe('queued')
    expect((await db.doc('mail/q-6').get()).get('message.attachments')).toBeUndefined()
  })

  test('a skill whose creator is not an expert emails nobody; at most 20 emails an expert a day', async () => {
    await db.doc('skills/learner-skill').set({ title: 'Mine', creatorId: 'learner-1', stepCount: 2 })
    await db.doc('skills/learner-skill/steps/step-2').set({ number: 2, title: 'Mine too' })
    expect(await email('q-7', question({ skillId: 'learner-skill' }))).toBe('no-expert')
    await db.doc('emailCounts/expert-1').set({ day: Math.floor(NOW / 86_400_000), count: 20 })
    expect(await email('q-8', question({ learnerId: 'learner-9' }))).toBe('limit')
    expect((await db.doc('mail/q-8').get()).exists).toBe(false)
  })

  test('a mail document that can not be written is recorded as failed and not tried again', async () => {
    await db.doc('mail/q-9').set({ to: 'already@example.com' })
    expect(await email('q-9')).toBe('failed')
    expect((await db.doc('emailAlerts/q-9').get()).get('status')).toBe('failed')
    expect(await email('q-9')).toBe('already')
  })

  test("at most 3 emails a learner's questions cause in a day", async () => {
    for (const id of ['a1', 'a2', 'a3']) expect(await email(id)).toBe('queued')
    expect(await email('a4')).toBe('limit')
    expect((await db.doc('mail/a4').get()).exists).toBe(false)
  })
})
