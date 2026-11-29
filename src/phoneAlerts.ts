// Phone alerts (#129): the switch, the expert's private WhatsApp number, and the mark that
// the expert is on the dashboard. The WhatsApp messages themselves are sent by Cloud Functions
// (functions/src), which read these documents with the Admin SDK.
import { deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from './firebase'
import { normalizePhone } from './expertPhone.ts'

// Calls onChange with whether phone alerts are on, now and whenever the switch changes.
// Off when the switch is missing or can not be read.
export function watchPhoneAlertsOn(onChange: (on: boolean) => void): () => void {
  return onSnapshot(
    doc(db, 'settings', 'phoneAlerts'),
    (snapshot) => onChange(snapshot.get('on') === true),
    (e) => {
      console.error('Could not read the phone alerts switch', e)
      onChange(false)
    },
  )
}

// The expert's saved number, or '' when none.
export async function loadExpertPhone(expertId: string): Promise<string> {
  const saved = await getDoc(doc(db, 'expertPhones', expertId))
  const phone: unknown = saved.get('phone')
  return typeof phone === 'string' ? phone : ''
}

// Saves the number, or removes it when the box is empty. Throws on a number that is not one.
export async function saveExpertPhone(expertId: string, text: string): Promise<void> {
  const ref = doc(db, 'expertPhones', expertId)
  if (text.trim() === '') return deleteDoc(ref)
  const phone = normalizePhone(text)
  if (!phone) throw new Error('Not a WhatsApp number.')
  await setDoc(ref, { phone, updatedAt: serverTimestamp() })
}

// Records that the expert has the dashboard open; the server messages only experts not seen
// for 2 minutes.
export function markExpertActive(expertId: string): Promise<void> {
  return setDoc(doc(db, 'expertPresence', expertId), { lastActiveAt: serverTimestamp() })
}
