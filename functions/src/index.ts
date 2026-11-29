// Surtrix's Cloud Functions: telling an expert about a new question when they are away from the
// dashboard. By email through the Firebase Trigger Email extension (#135), behind the switch
// settings/emailAlerts. The WhatsApp option (#129) is kept off in phoneFunctions.ts.
import { getAuth } from 'firebase-admin/auth'
import { logger } from 'firebase-functions'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { getFirestore, initializeApp } from './admin.ts'
import { emailForQuestion } from './emailAlerts.ts'
import { REGION, SITE_URL } from './params.ts'

initializeApp()

export const emailExpert = onDocumentCreated({ document: 'questions/{questionId}', region: REGION, maxInstances: 2 }, async (event) => {
  const question = event.data?.data()
  if (!question) return
  const outcome = await emailForQuestion(getFirestore(), event.params.questionId, question, {
    nowMs: Date.now(),
    siteUrl: SITE_URL.value(),
    // The expert's Google sign in address, read on the server only; never stored where the app reads.
    emailOf: async (userId) => (await getAuth().getUser(userId).catch(() => null))?.email ?? null,
  })
  logger.info('Email alert', { questionId: event.params.questionId, outcome })
})
