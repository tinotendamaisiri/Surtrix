// Surtrix's Cloud Functions (#129): phone alerts for experts, behind the switch in
// settings/phoneAlerts. Twilio's keys are Cloud Functions secrets, never in the repo.
import { logger } from 'firebase-functions'
import { defineSecret, defineString } from 'firebase-functions/params'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { onRequest } from 'firebase-functions/v2/https'
import twilio from 'twilio'
import { getFirestore, initializeApp } from './admin.ts'
import { alertForQuestion, answerByText } from './alerts.ts'
import { isFromTwilio } from './twilioSignature.ts'

initializeApp()

const TWILIO_ACCOUNT_SID = defineSecret('TWILIO_ACCOUNT_SID')
const TWILIO_AUTH_TOKEN = defineSecret('TWILIO_AUTH_TOKEN')
// The Twilio number texts come from (+1...), or a Messaging Service id (MG...).
const TWILIO_FROM = defineString('TWILIO_FROM')
// Where the link in a text opens the question.
const SITE_URL = defineString('SITE_URL', { default: 'https://surtrix.com' })
// The reply webhook's public address, exactly as set in Twilio, for the signature check.
const REPLY_URL = defineString('REPLY_URL', { default: 'https://us-central1-surtrix-50d22.cloudfunctions.net/textReply' })

// Firestore is in nam5; us-central1 is its closest region.
const REGION = 'us-central1'

export const textExpert = onDocumentCreated(
  { document: 'questions/{questionId}', region: REGION, secrets: [TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN], maxInstances: 2 },
  async (event) => {
    const question = event.data?.data()
    if (!question) return
    const client = twilio(TWILIO_ACCOUNT_SID.value(), TWILIO_AUTH_TOKEN.value())
    const from = TWILIO_FROM.value()
    const outcome = await alertForQuestion(getFirestore(), event.params.questionId, question, {
      nowMs: Date.now(),
      siteUrl: SITE_URL.value(),
      send: async (to, body) => {
        const sent = await client.messages.create(from.startsWith('MG') ? { to, body, messagingServiceSid: from } : { to, body, from })
        return sent.sid
      },
    })
    logger.info('Phone alert', { questionId: event.params.questionId, outcome })
  },
)

function xml(words: string): string {
  return words.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export const textReply = onRequest({ region: REGION, secrets: [TWILIO_AUTH_TOKEN], maxInstances: 2 }, async (req, res) => {
  const params = (req.body ?? {}) as Record<string, unknown>
  if (req.method !== 'POST' || !isFromTwilio(TWILIO_AUTH_TOKEN.value(), req.get('X-Twilio-Signature'), REPLY_URL.value(), params)) {
    logger.warn('Refused a reply webhook request without a valid Twilio signature')
    res.status(403).send('Forbidden')
    return
  }
  const settings = await getFirestore().doc('settings/phoneAlerts').get()
  const words =
    settings.get('on') === true
      ? await answerByText(getFirestore(), { from: String(params.From ?? ''), body: String(params.Body ?? '') }, Date.now())
      : 'Surtrix phone alerts are off right now. Answer on the expert dashboard.'
  logger.info('Reply by text', { messageSid: String(params.MessageSid ?? ''), words })
  res.type('text/xml').send(`<?xml version="1.0" encoding="UTF-8"?><Response><Message>${xml(words)}</Message></Response>`)
})
