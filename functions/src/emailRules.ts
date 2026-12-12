// Email alerts (#135): what an expert's email says. No Firebase calls here, so the tests can
// check it. Sent by the Firebase Trigger Email extension from a mail document.

// The bench photo is attached only up to this size, so the mail document (the photo grows by a
// third as base64) stays under Firestore's 1 MiB limit with room for the rest.
export const MOST_EMAIL_PHOTO_BYTES = 600_000

export const EMAIL_PHOTO_ID = 'bench-photo'

// Mail documents hold the expert's address and the photo: Firestore deletes them through a TTL
// policy on mail.expireAt (README), a day after they are written.
export const MAIL_KEPT_MS = 24 * 60 * 60 * 1000

// Only a JPEG is attached as one: it starts with FF D8 FF.
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
}

export type EmailQuestion = { skillTitle: string; stepNumber: number; stepTitle: string; question: string; link: string; hasPhoto: boolean }

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

// Cut by whole characters, never through an emoji.
function clip(text: string, max: number): string {
  const plain = [...text.replace(/\s+/g, ' ').trim()]
  return plain.length <= max ? plain.join('') : `${plain.slice(0, max - 3).join('').trimEnd()}...`
}

export function emailSubject(q: EmailQuestion): string {
  return `Surtrix Tech: a learner needs help with ${clip(q.skillTitle, 60)}, step ${q.stepNumber}`
}

export function emailText(q: EmailQuestion): string {
  return [
    `A learner needs help with ${q.skillTitle.trim()}, step ${q.stepNumber}: ${q.stepTitle.trim()}.`,
    '',
    `They asked: "${q.question.trim()}"`,
    '',
    q.hasPhoto ? 'Their bench photo is attached.' : 'Their bench photo is on the dashboard.',
    '',
    `Answer this question: ${q.link}`,
  ].join('\n')
}

export function emailHtml(q: EmailQuestion): string {
  const photo = q.hasPhoto
    ? `<p><img src="cid:${EMAIL_PHOTO_ID}" alt="The learner's bench photo" width="480" style="max-width:100%;height:auto;border-radius:12px" /></p>`
    : '<p style="color:#5b6472">Their bench photo is on the dashboard.</p>'
  return [
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#0b1e3c;max-width:520px">',
    `<p style="margin:0 0 4px;color:#5b6472">A learner needs help with</p>`,
    `<p style="margin:0 0 16px;font-size:18px"><b>${escapeHtml(q.skillTitle.trim())}</b>, step ${q.stepNumber}: ${escapeHtml(q.stepTitle.trim())}</p>`,
    `<p style="margin:0 0 16px">They asked: <b>&ldquo;${escapeHtml(q.question.trim())}&rdquo;</b></p>`,
    photo,
    `<p style="margin:24px 0"><a href="${escapeHtml(q.link)}" style="display:inline-block;background:#f9d440;color:#0b1e3c;text-decoration:none;font-weight:bold;padding:14px 24px;border-radius:999px">Answer this question</a></p>`,
    '<p style="color:#5b6472;font-size:13px">You get this because no expert had the Surtrix Tech dashboard open when the question came in.</p>',
    '</div>',
  ].join('')
}
