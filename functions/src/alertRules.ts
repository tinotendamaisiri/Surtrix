// Phone alerts (#129): the rules for messaging an expert on WhatsApp about a learner's
// question and for reading their reply. No Firebase or Twilio calls here, so the tests can
// check them.

// An expert seen on the dashboard this recently is watching, and is not texted.
export const ACTIVE_WINDOW_MS = 2 * 60 * 1000

// Texts sent to one expert in one UTC day, at most.
export const MOST_TEXTS_A_DAY = 20

// Texts one learner's questions can cause in one UTC day, at most, so nobody can use up an
// expert's texts by asking again and again.
export const MOST_TEXTS_A_LEARNER_A_DAY = 3

// The longest answer, the same as the dashboard's (REPLY_MAX_LENGTH in src/experts.ts).
export const REPLY_MAX_LENGTH = 2000

// A reply without a reference answers the newest open question texted in this time.
export const REPLY_WINDOW_MS = 24 * 60 * 60 * 1000

// A WhatsApp number in international form: +, then 8 to 15 digits, the first not 0. Spaces,
// dots, dashes and brackets are allowed while typing and dropped. null: not a number.
export function normalizePhone(text: string): string | null {
  const compact = text.trim().replace(/[\s().-]/g, '')
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null
}

// Twilio names a WhatsApp number as whatsapp:+15551234567, in what it sends and receives.
const WHATSAPP = 'whatsapp:'

export function whatsappAddress(phone: string): string {
  return `${WHATSAPP}${phone}`
}

// The number in a sender's address, with or without whatsapp:, or null.
export function phoneOfAddress(address: string): string | null {
  const trimmed = address.trim()
  return normalizePhone(trimmed.toLowerCase().startsWith(WHATSAPP) ? trimmed.slice(WHATSAPP.length) : trimmed)
}

export function isActive(lastActiveMs: number | null, nowMs: number): boolean {
  return lastActiveMs !== null && nowMs - lastActiveMs < ACTIVE_WINDOW_MS
}

export function utcDay(ms: number): number {
  return Math.floor(ms / 86_400_000)
}

export type TextCount = { day: number; count: number }

// The count after one more text, or null when today's limit (most) is reached.
export function nextCount(previous: TextCount | null, nowMs: number, most = MOST_TEXTS_A_DAY): TextCount | null {
  const day = utcDay(nowMs)
  const count = previous && previous.day === day ? previous.count + 1 : 1
  return count > most ? null : { day, count }
}

// Letters and digits that can not be mistaken for each other on a small screen.
const REF_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

// A short reference for a question, the same every time for the same id, so an expert
// with several open questions can say which one a reply answers.
export function refFor(questionId: string): string {
  let hash = 2166136261
  for (const char of questionId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0
  let ref = ''
  for (let i = 0; i < 4; i++) {
    ref += REF_LETTERS[hash % REF_LETTERS.length]
    hash = Math.floor(hash / REF_LETTERS.length) ^ Math.imul(hash, 31)
    hash >>>= 0
  }
  return ref
}

// Cut by whole characters, so an emoji is never split in half.
function clip(text: string, max: number): string {
  const plain = [...text.replace(/\s+/g, ' ').trim()]
  return plain.length <= max ? plain.join('') : `${plain.slice(0, max - 3).join('').trimEnd()}...`
}

export function questionLink(siteUrl: string, questionId: string): string {
  return `${siteUrl.replace(/\/+$/, '')}/#expert/q/${encodeURIComponent(questionId)}`
}

export type AlertQuestion = { skillTitle: string; stepNumber: number; stepTitle: string; question: string }

// The message an expert gets: what the learner is doing, their question, and how to answer.
export function alertText(question: AlertQuestion, ref: string, link: string): string {
  return [
    `Surtrix Tech: a learner needs help with "${clip(question.skillTitle, 40)}", step ${question.stepNumber}: ${clip(question.stepTitle, 40)}.`,
    `They asked: "${clip(question.question, 140)}"`,
    `Reply to this message to answer (start with #${ref} if several are open), or answer with a photo: ${link}`,
  ].join('\n')
}

// A reply's words, and the question reference it starts with, if any ("#K7P2 Move the LED").
export function parseReply(body: string): { ref: string | null; text: string } {
  const match = /^\s*#([A-Za-z2-9]{4})(?![A-Za-z0-9])[\s:,.]*/.exec(body)
  if (!match) return { ref: null, text: body.trim() }
  return { ref: match[1]!.toUpperCase(), text: body.slice(match[0].length).trim() }
}

export type SentAlert = { questionId: string; ref: string; sentAtMs: number }

// The alerts a reply may answer, best first: the one its reference names, or else every
// alert of the last day, newest first. The caller takes the first whose question is open.
export function replyCandidates(alerts: readonly SentAlert[], ref: string | null, nowMs: number): string[] {
  if (ref) return alerts.filter((a) => a.ref === ref).sort((a, b) => b.sentAtMs - a.sentAtMs).map((a) => a.questionId)
  return alerts
    .filter((a) => nowMs - a.sentAtMs < REPLY_WINDOW_MS)
    .sort((a, b) => b.sentAtMs - a.sentAtMs)
    .map((a) => a.questionId)
}

// Words for opting out, back in, and for help, and the WhatsApp sandbox's own "join
// two-words" message: never an answer, and never answered. Yes is left out: it is a real
// answer to a learner.
const KEYWORDS = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'START', 'UNSTOP', 'HELP', 'INFO', 'OPTOUT', 'REVOKE'])

// A step's document id: step-1 to step-N (src/skillDocuments.ts).
export function isStepId(stepId: string): boolean {
  return /^step-[1-9]\d{0,2}$/.test(stepId)
}

export function isKeyword(body: string): boolean {
  const words = body.trim().replace(/[.!]+$/, '')
  return KEYWORDS.has(words.toUpperCase()) || /^join\s+[a-z]+-[a-z]+$/i.test(words)
}

// The word an expert sends to start the sandbox's 24 hour window (free form messages reach
// them only within 24 hours of their own last message): never an answer, whatever is open.
export function isReadyWord(body: string): boolean {
  return body.trim().replace(/[.!]+$/, '').toUpperCase() === 'SURTRIX'
}

// What the expert's reply gets back, by WhatsApp.
export const REPLY_WORDS = {
  sent: 'Thanks, your answer was sent to the learner.',
  ready: 'You will get Surtrix Tech questions here for the next 24 hours.',
  photo: 'Photos can not be saved from WhatsApp. Open the link in the question message to answer with a photo.',
  empty: 'Write your answer in the message.',
  tooLong: `Keep your answer under ${REPLY_MAX_LENGTH} characters.`,
  nothingOpen: 'There is no open question to answer right now. Open Surtrix Tech to see the questions.',
  alreadyAnswered: 'That question was already answered.',
  whichOne: 'Several questions are open. Start your reply with the reference from the message, like #K7P2.',
} as const
