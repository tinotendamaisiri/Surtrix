// Phone alerts (#129): texting a skill's expert about a new question when they are away
// from the dashboard, and saving their reply by text as their answer. The Firestore and the
// sender are passed in, so the tests run these against the emulator with no Twilio call.
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore'
import {
  alertText,
  isActive,
  nextCount,
  normalizePhone,
  parseReply,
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

// Sends one text and returns its id. Throws when Twilio refuses it.
export type Sender = (to: string, body: string) => Promise<string>

export type AlertOutcome = 'off' | 'no-expert' | 'active' | 'no-phone' | 'already' | 'limit' | 'sent' | 'failed'

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function millis(value: unknown): number | null {
  return value instanceof Timestamp ? value.toMillis() : null
}

// The expert who answers for a skill: its creator when an expert, or for the demo skill the
// expert the switch names.
async function skillExpert(db: Firestore, skillId: string, demoExpertId: string): Promise<string | null> {
  const skill = await db.doc(`skills/${skillId}`).get()
  const expertId = skillId === DEMO_SKILL_ID ? demoExpertId : text(skill.get('creatorId'))
  if (!expertId) return null
  const expert = await db.doc(`experts/${expertId}`).get()
  return expert.exists ? expertId : null
}

// Texts the skill's expert about a new question, at most once per question and at most
// MOST_TEXTS_A_DAY a day per expert, unless the switch is off, the expert was on the
// dashboard in the last 2 minutes, or they saved no number.
export async function alertForQuestion(
  db: Firestore,
  questionId: string,
  question: Record<string, unknown>,
  deps: { nowMs: number; send: Sender; siteUrl: string },
): Promise<AlertOutcome> {
  const settings = await db.doc('settings/phoneAlerts').get()
  if (settings.get('on') !== true) return 'off'
  const expertId = await skillExpert(db, text(question.skillId), text(settings.get('demoExpertId')))
  if (!expertId) return 'no-expert'
  const presence = await db.doc(`expertPresence/${expertId}`).get()
  if (isActive(millis(presence.get('lastActiveAt')), deps.nowMs)) return 'active'
  const phone = normalizePhone(text((await db.doc(`expertPhones/${expertId}`).get()).get('phone')))
  if (!phone) return 'no-phone'

  const ref = refFor(questionId)
  const alertRef = db.doc(`alerts/${questionId}`)
  const countRef = db.doc(`alertCounts/${expertId}`)
  // One transaction, so a trigger delivered twice texts once and the daily count holds.
  const claimed = await db.runTransaction(async (tx) => {
    const [alert, counted] = await Promise.all([tx.get(alertRef), tx.get(countRef)])
    if (alert.exists) return 'already' as const
    const previous = counted.exists ? (counted.data() as TextCount) : null
    const next = nextCount(previous, deps.nowMs)
    const base = { questionId, expertId, ref, createdAt: Timestamp.fromMillis(deps.nowMs) }
    if (!next) {
      tx.set(alertRef, { ...base, status: 'limit' })
      return 'limit' as const
    }
    tx.set(countRef, next)
    tx.set(alertRef, { ...base, status: 'sending' })
    return 'claimed' as const
  })
  if (claimed !== 'claimed') return claimed

  const body = alertText(
    {
      skillTitle: text(question.skillTitle),
      stepNumber: typeof question.stepNumber === 'number' ? question.stepNumber : 0,
      stepTitle: text(question.stepTitle),
      question: text(question.question),
    },
    ref,
    questionLink(deps.siteUrl, questionId),
  )
  try {
    const sid = await deps.send(phone, body)
    await alertRef.update({ status: 'sent', sid, sentAt: Timestamp.fromMillis(deps.nowMs) })
    return 'sent'
  } catch (e) {
    // Not thrown again: a retried trigger must not text twice, and the dashboard still has it.
    await alertRef.update({ status: 'failed', error: e instanceof Error ? e.message.slice(0, 500) : 'unknown' })
    return 'failed'
  }
}

// Saves an expert's reply by text as their answer: on the question, and as a saved answer
// under its step, as the dashboard does (replyToQuestion in src/experts.ts). Returns the
// words texted back.
export async function answerByText(db: Firestore, message: { from: string; body: string }, nowMs: number): Promise<string> {
  const phone = normalizePhone(message.from)
  const owners = phone ? await db.collection('expertPhones').where('phone', '==', phone).limit(2).get() : null
  // A number saved by two accounts is nobody's for certain, so it answers nothing.
  if (!owners || owners.size !== 1) return REPLY_WORDS.unknownNumber
  const expertId = owners.docs[0]!.id
  const expertName = text((await db.doc(`experts/${expertId}`).get()).get('name')).trim()
  if (!expertName) return REPLY_WORDS.unknownNumber

  const { ref, text: answer } = parseReply(message.body)
  if (!answer) return REPLY_WORDS.empty
  if (answer.length > REPLY_MAX_LENGTH) return REPLY_WORDS.tooLong

  const sent = await db.collection('alerts').where('expertId', '==', expertId).where('status', '==', 'sent').get()
  const alerts: SentAlert[] = sent.docs.map((d) => ({ questionId: d.id, ref: text(d.get('ref')), sentAtMs: millis(d.get('sentAt')) ?? 0 }))
  const candidates = replyCandidates(alerts, ref, nowMs)
  if (candidates.length === 0) return REPLY_WORDS.nothingOpen

  for (const questionId of candidates) {
    const outcome = await db.runTransaction(async (tx) => {
      const questionRef = db.doc(`questions/${questionId}`)
      const question = await tx.get(questionRef)
      if (!question.exists || question.get('status') !== 'open') return 'closed' as const
      const skillId = text(question.get('skillId'))
      const stepId = text(question.get('stepId'))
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
