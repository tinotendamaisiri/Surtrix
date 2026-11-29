// Surtrix's Cloud Functions (#129): WhatsApp alerts for experts through Twilio, behind the
// switch in settings/phoneAlerts. Twilio's keys are Cloud Functions secrets, never in the repo.
import { logger } from 'firebase-functions'
import { defineSecret, defineString } from 'firebase-functions/params'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { onRequest } from 'firebase-functions/v2/https'
import twilio from 'twilio'
import { getFirestore, initializeApp } from './admin.ts'
import { alertForQuestion, answerByText } from './alerts.ts'
import { whatsappAddress } from './alertRules.ts'
import { webhookResponse } from './twilioSignature.ts'

initializeApp()

const TWILIO_ACCOUNT_SID = defineSecret('TWILIO_ACCOUNT_SID')
const TWILIO_AUTH_TOKEN = defineSecret('TWILIO_AUTH_TOKEN')
// The WhatsApp number messages come from: Twilio's WhatsApp sandbox, until a sender of our own.
const TWILIO_FROM = defineString('TWILIO_FROM', { default: 'whatsapp:+14155238886' })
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
    const from = TWILIO_FROM.value().toLowerCase().startsWith('whatsapp:') ? TWILIO_FROM.value() : whatsappAddress(TWILIO_FROM.value())
    const outcome = await alertForQuestion(getFirestore(), event.params.questionId, question, {
      nowMs: Date.now(),
      siteUrl: SITE_URL.value(),
      send: async (to, body) => {
        const sent = await client.messages.create({ to: whatsappAddress(to), from, body })
        return sent.sid
      },
    })
    logger.info('Phone alert', { questionId: event.params.questionId, outcome })
  },
)

export const textReply = onRequest({ region: REGION, secrets: [TWILIO_AUTH_TOKEN], maxInstances: 2 }, async (req, res) => {
  const params = (req.body ?? {}) as Record<string, unknown>
  const reply = await webhookResponse(
    { method: req.method, signature: req.get('X-Twilio-Signature'), params },
    { authToken: TWILIO_AUTH_TOKEN.value(), url: REPLY_URL.value() },
    async (message) => {
      // Off: nothing is saved and nothing is texted back.
      const settings = await getFirestore().doc('settings/phoneAlerts').get()
      return settings.get('on') === true ? answerByText(getFirestore(), message, Date.now()) : null
    },
  )
  if (reply.status !== 200) logger.warn('Refused a reply webhook request without a valid Twilio signature')
  else logger.info('Reply by WhatsApp', { messageSid: String(params.MessageSid ?? ''), textedBack: reply.body.includes('<Message>') })
  res.status(reply.status).type(reply.status === 200 ? 'text/xml' : 'text/plain').send(reply.body)
})
