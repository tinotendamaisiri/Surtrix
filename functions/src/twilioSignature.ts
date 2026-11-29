// Phone alerts (#129): every request to the reply webhook must carry Twilio's signature,
// made with the account's auth token over the exact public address Twilio called and the
// form fields it sent. Anything else is refused before it is read.
import twilio from 'twilio'

export function isFromTwilio(authToken: string, signature: string | undefined, url: string, params: Record<string, unknown>): boolean {
  if (!authToken || !signature) return false
  return twilio.validateRequest(authToken, signature, url, params)
}

// For the tests: the signature Twilio would send.
export function twilioSignatureFor(authToken: string, url: string, params: Record<string, string>): string {
  return twilio.getExpectedTwilioSignature(authToken, url, params)
}

export type WebhookRequest = { method: string; signature: string | undefined; params: Record<string, unknown> }

// The reply webhook's answer to one request: 403 unless signed by Twilio, else the TwiML that
// texts back answer's words, or nothing when answer gives none.
export async function webhookResponse(
  request: WebhookRequest,
  check: { authToken: string; url: string },
  answer: (message: { from: string; body: string; photos: number }) => Promise<string | null>,
): Promise<{ status: number; body: string }> {
  if (request.method !== 'POST' || !isFromTwilio(check.authToken, request.signature, check.url, request.params)) {
    return { status: 403, body: 'Forbidden' }
  }
  const photos = Number(request.params.NumMedia ?? 0)
  const words = await answer({ from: String(request.params.From ?? ''), body: String(request.params.Body ?? ''), photos: Number.isFinite(photos) ? photos : 0 })
  const message = words === null ? '' : `<Message>${words.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</Message>`
  return { status: 200, body: `<?xml version="1.0" encoding="UTF-8"?><Response>${message}</Response>` }
}
