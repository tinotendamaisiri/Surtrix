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
