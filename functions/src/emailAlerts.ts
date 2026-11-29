// Email alerts (#135): when a question comes in and the skill's expert has not been on the
// dashboard for 2 minutes, a mail document asks the Firebase Trigger Email extension to email
// them at their sign in address, at most once per question. The Firestore and the address
// lookup are passed in, so the tests run this against the emulator with no email sent.
import { Timestamp, type Firestore } from 'firebase-admin/firestore'
import { questionLink } from './alertRules.ts'
import { alertTarget, claimAlert } from './alerts.ts'
import { shownQuestion } from './questionWording.ts'
import { EMAIL_PHOTO_ID, emailHtml, emailSubject, emailText, isJpeg, MAIL_KEPT_MS, MOST_EMAIL_PHOTO_BYTES } from './emailRules.ts'

export type EmailOutcome = 'off' | 'no-skill' | 'no-expert' | 'active' | 'no-email' | 'already' | 'limit' | 'queued' | 'failed'

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

// The question's photo as bytes, from the Admin SDK's Buffer (or any Uint8Array).
function photoBytes(value: unknown): Uint8Array | null {
  return value instanceof Uint8Array && value.length > 0 ? value : null
}

export async function emailForQuestion(
  db: Firestore,
  questionId: string,
  question: Record<string, unknown>,
  deps: { nowMs: number; siteUrl: string; emailOf: (userId: string) => Promise<string | null> },
): Promise<EmailOutcome> {
  const settings = await db.doc('settings/emailAlerts').get()
  if (settings.get('on') !== true) return 'off'
  const target = await alertTarget(db, question, text(settings.get('demoExpertId')), deps.nowMs)
  if (typeof target === 'string') return target
  const to = (await deps.emailOf(target.expertId))?.trim()
  if (!to) return 'no-email'

  const claimed = await claimAlert(db, { alerts: 'emailAlerts', expertCounts: 'emailCounts', learnerCounts: 'learnerEmailCounts' }, questionId, target, deps.nowMs)
  if (claimed !== 'claimed') return claimed

  const photo = photoBytes(question.frame)
  const withPhoto = photo !== null && photo.length <= MOST_EMAIL_PHOTO_BYTES && isJpeg(photo)
  const content = {
    skillTitle: target.skillTitle,
    stepNumber: target.stepNumber,
    stepTitle: target.stepTitle,
    // Without the learner's request phrase (#141); the question stays stored as typed.
    question: shownQuestion(text(question.question)),
    link: questionLink(deps.siteUrl, questionId),
    hasPhoto: withPhoto,
  }
  const alertRef = db.doc(`emailAlerts/${questionId}`)
  try {
    // The mail document's id is the question's, so it can only ever be made once.
    await db.doc(`mail/${questionId}`).create({
      to,
      expireAt: Timestamp.fromMillis(deps.nowMs + MAIL_KEPT_MS),
      message: {
        subject: emailSubject(content),
        text: emailText(content),
        html: emailHtml(content),
        ...(withPhoto
          ? { attachments: [{ filename: 'bench-photo.jpg', content: Buffer.from(photo).toString('base64'), encoding: 'base64', contentType: 'image/jpeg', cid: EMAIL_PHOTO_ID }] }
          : {}),
      },
    })
    await alertRef.update({ status: 'queued', queuedAt: Timestamp.fromMillis(deps.nowMs) })
    return 'queued'
  } catch (e) {
    // Not thrown again: a retried trigger must not email twice, and the dashboard still has it.
    await alertRef.update({ status: 'failed', error: e instanceof Error ? e.message.slice(0, 500) : 'unknown' })
    return 'failed'
  }
}
