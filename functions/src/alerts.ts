// Phone alerts (#129): messaging a skill's expert on WhatsApp about a new question when they
// are away from the dashboard, and saving their WhatsApp reply as their answer. The
// Firestore and the sender are passed in, so the tests run these against the emulator with
// no Twilio call.
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore'
import {
  alertText,
  isActive,
  isKeyword,
  isReadyWord,
  isStepId,
  MOST_TEXTS_A_LEARNER_A_DAY,
  nextCount,
  normalizePhone,
  parseReply,
  phoneOfAddress,
  questionLink,
  refFor,
  REPLY_MAX_LENGTH,
  REPLY_WORDS,
  replyCandidates,
  type SentAlert,
  type TextCount,
} from './alertRules.ts'

// The demo skill: it has no expert creator, so the switch names who answers for it.
export const DEMO_SKILL_ID = 'sample-led'

// Sends one WhatsApp message to a number (+15551234567) and returns its id. Throws when Twilio
// refuses it.
export type Sender = (to: string, body: string) => Promise<string>

export type AlertOutcome = 'off' | 'no-skill' | 'no-expert' | 'active' | 'no-phone' | 'already' | 'limit' | 'sent' | 'failed'

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function millis(value: unknown): number | null {
  return value instanceof Timestamp ? value.toMillis() : null
}

// The expert who answers for a skill: its creator when an expert, or for the demo skill the
// expert the switch names.
async function skillExpert(db: Firestore, skillId: string, creatorId: string, demoExpertId: string): Promise<string | null> {
  const expertId = skillId === DEMO_SKILL_ID ? demoExpertId : creatorId
  if (!expertId) return null
  const expert = await db.doc(`experts/${expertId}`).get()
  return expert.exists ? expertId : null
}

// Who to tell about a new question, by the same rules for every channel: the skill and step as
// saved (never as the learner's question wrote them), only for a skill and step that exist and
// that this learner can open, the skill's expert (its creator when an expert, or for the demo
// skill the expert the switch names), and not one seen on the dashboard in the last 2 minutes.
export type AlertTarget = { expertId: string; learnerId: string; skillTitle: string; stepNumber: number; stepTitle: string }

export async function alertTarget(
  db: Firestore,
  question: Record<string, unknown>,
  demoExpertId: string,
  nowMs: number,
): Promise<AlertTarget | 'no-skill' | 'no-expert' | 'active'> {
  const skillId = text(question.skillId)
  const learnerId = text(question.learnerId)
  const stepId = text(question.stepId)
  // Only a real step id, so a made up path can never point an alert or an answer elsewhere.
  const skill = skillId && !skillId.includes('/') && isStepId(stepId) ? await db.doc(`skills/${skillId}`).get() : null
  const step = skill?.exists ? await db.doc(`skills/${skillId}/steps/${stepId}`).get() : null
  const readable = skillId === DEMO_SKILL_ID || skill?.get('published') === true || (learnerId !== '' && skill?.get('creatorId') === learnerId)
  if (!skill?.exists || !step?.exists || !readable) return 'no-skill'
  const expertId = await skillExpert(db, skillId, text(skill.get('creatorId')), demoExpertId)
  if (!expertId) return 'no-expert'
  const presence = await db.doc(`expertPresence/${expertId}`).get()
  if (isActive(millis(presence.get('lastActiveAt')), nowMs)) return 'active'
  return {
    expertId,
    learnerId,
    skillTitle: text(skill.get('title')),
    stepNumber: typeof step.get('number') === 'number' ? (step.get('number') as number) : 0,
    stepTitle: text(step.get('title')),
  }
}

// Claims the one alert a question may cause on a channel, in one transaction, so a trigger
// delivered twice alerts once and the daily counts hold: at most MOST_TEXTS_A_DAY a day per
// expert and MOST_TEXTS_A_LEARNER_A_DAY a day per learner. The collections are the channel's.
export async function claimAlert(
  db: Firestore,
  collections: { alerts: string; expertCounts: string; learnerCounts: string },
  questionId: string,
  target: AlertTarget,
  nowMs: number,
  extra: Record<string, unknown> = {},
): Promise<'claimed' | 'already' | 'limit'> {
  const alertRef = db.doc(`${collections.alerts}/${questionId}`)
  const countRef = db.doc(`${collections.expertCounts}/${target.expertId}`)
  const learnerCountRef = db.doc(`${collections.learnerCounts}/${target.learnerId || 'unknown'}`)
  return db.runTransaction(async (tx) => {
    const [alert, counted, learnerCounted] = await Promise.all([tx.get(alertRef), tx.get(countRef), tx.get(learnerCountRef)])
    if (alert.exists) return 'already' as const
    const next = nextCount(counted.exists ? (counted.data() as TextCount) : null, nowMs)
    const learnerNext = nextCount(learnerCounted.exists ? (learnerCounted.data() as TextCount) : null, nowMs, MOST_TEXTS_A_LEARNER_A_DAY)
    const base = { questionId, expertId: target.expertId, createdAt: Timestamp.fromMillis(nowMs), ...extra }
    if (!next || !learnerNext) {
      tx.set(alertRef, { ...base, status: 'limit' })
      return 'limit' as const
    }
    tx.set(countRef, next)
    tx.set(learnerCountRef, learnerNext)
    tx.set(alertRef, { ...base, status: 'sending' })
    return 'claimed' as const
  })
}

// Messages the skill's expert on WhatsApp about a new question (kept switched off for a future
// phone option, #129), unless the switch is off, the expert was on the dashboard in the last 2
// minutes, or they saved no number.
export async function alertForQuestion(
  db: Firestore,
  questionId: string,
  question: Record<string, unknown>,
  deps: { nowMs: number; send: Sender; siteUrl: string },
): Promise<AlertOutcome> {
  const settings = await db.doc('settings/phoneAlerts').get()
  if (settings.get('on') !== true) return 'off'
  const target = await alertTarget(db, question, text(settings.get('demoExpertId')), deps.nowMs)
  if (typeof target === 'string') return target
  const phone = normalizePhone(text((await db.doc(`expertPhones/${target.expertId}`).get()).get('phone')))
  if (!phone) return 'no-phone'

  const ref = refFor(questionId)
  const alertRef = db.doc(`alerts/${questionId}`)
  const claimed = await claimAlert(db, { alerts: 'alerts', expertCounts: 'alertCounts', learnerCounts: 'learnerAlertCounts' }, questionId, target, deps.nowMs, { ref })
  if (claimed !== 'claimed') return claimed

  const body = alertText(
    { skillTitle: target.skillTitle, stepNumber: target.stepNumber, stepTitle: target.stepTitle, question: text(question.question) },
    ref,
    questionLink(deps.siteUrl, questionId),
  )
  try {
    const sid = await deps.send(phone, body)
    await alertRef.update({ status: 'sent', sid, sentAt: Timestamp.fromMillis(deps.nowMs) })
    return 'sent'
  } catch (e) {
    // Not thrown again: a retried trigger must not message twice, and the dashboard still has it.
    await alertRef.update({ status: 'failed', error: e instanceof Error ? e.message.slice(0, 500) : 'unknown' })
    return 'failed'
  }
}

// Saves an expert's reply by text as their answer: on the question, and as a saved answer
// under its step, as the dashboard does (replyToQuestion in src/experts.ts). Returns the
// words texted back, or null to text nothing back: to a number no expert saved (every text
// back costs money) and to Twilio's opt out and help words, which are never an answer.
export async function answerByText(db: Firestore, message: { from: string; body: string; photos?: number }, nowMs: number): Promise<string | null> {
  if (isKeyword(message.body)) return null
  // WhatsApp senders come as whatsapp:+15551234567.
  const phone = phoneOfAddress(message.from)
  const owners = phone ? await db.collection('expertPhones').where('phone', '==', phone).limit(2).get() : null
  // A number saved by two accounts is nobody's for certain, so it answers nothing.
  if (!owners || owners.size !== 1) return null
  const expertId = owners.docs[0]!.id
  const expertName = text((await db.doc(`experts/${expertId}`).get()).get('name')).trim()
  if (!expertName) return null
  if (isReadyWord(message.body)) return REPLY_WORDS.ready
  // A photo can not be stored from WhatsApp here; its caption alone is not the answer.
  if ((message.photos ?? 0) > 0) return REPLY_WORDS.photo

  const sent = await db.collection('alerts').where('expertId', '==', expertId).where('status', '==', 'sent').get()
  const alerts: SentAlert[] = sent.docs.map((d) => ({ questionId: d.id, ref: text(d.get('ref')), sentAtMs: millis(d.get('sentAt')) ?? 0 }))
  const parsed = parseReply(message.body)
  // A reference no text carried ("#step 3 is wrong") is part of the answer, not a reference.
  const known = parsed.ref !== null && alerts.some((a) => a.ref === parsed.ref)
  const ref = known ? parsed.ref : null
  const answer = known ? parsed.text : message.body.trim()
  if (!answer) return REPLY_WORDS.empty
  if (answer.length > REPLY_MAX_LENGTH) return REPLY_WORDS.tooLong
  let candidates = replyCandidates(alerts, ref, nowMs)
  if (!ref) {
    // With no reference, only one open question may take the reply: with several, the
    // expert is asked which, so no learner gets an answer meant for another.
    const open = await Promise.all(candidates.map(async (id) => ((await db.doc(`questions/${id}`).get()).get('status') === 'open' ? id : null)))
    candidates = open.filter((id): id is string => id !== null)
    if (candidates.length > 1) return REPLY_WORDS.whichOne
  }
  if (candidates.length === 0) return REPLY_WORDS.nothingOpen

  for (const questionId of candidates) {
    const outcome = await db.runTransaction(async (tx) => {
      const questionRef = db.doc(`questions/${questionId}`)
      const question = await tx.get(questionRef)
      if (!question.exists || question.get('status') !== 'open') return 'closed' as const
      const skillId = text(question.get('skillId'))
      const stepId = text(question.get('stepId'))
      if (!skillId || skillId.includes('/') || !isStepId(stepId)) return 'closed' as const
      tx.update(questionRef, {
        status: 'answered',
        reply: { text: answer, expertId, expertName, answeredAt: FieldValue.serverTimestamp() },
      })
      tx.set(db.doc(`skills/${skillId}/steps/${stepId}/answers/${questionId}`), {
        questionId,
        question: text(question.get('question')),
        answer,
        expertId,
        expertName,
        createdAt: FieldValue.serverTimestamp(),
      })
      tx.update(db.doc(`alerts/${questionId}`), { answeredAt: Timestamp.fromMillis(nowMs) })
      return 'answered' as const
    })
    if (outcome === 'answered') return REPLY_WORDS.sent
    // A reference names one question: if it is closed, say so rather than answer another.
    if (ref) return REPLY_WORDS.alreadyAnswered
  }
  return REPLY_WORDS.nothingOpen
}
