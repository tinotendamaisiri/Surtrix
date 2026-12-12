// Settings shared by Surtrix's Cloud Functions.
import { defineString } from 'firebase-functions/params'

// Where a link in an alert opens the question.
export const SITE_URL = defineString('SITE_URL', { default: 'https://surtrix.tech' })

// Firestore is in nam5; us-central1 is its closest region.
export const REGION = 'us-central1'
