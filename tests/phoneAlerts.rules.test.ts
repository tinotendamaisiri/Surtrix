// Phone alerts (#129): the switch, an expert's private number and their dashboard mark,
// through firestore.rules on the emulator (npm test starts it).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest'

let testEnv: RulesTestEnvironment

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-surtrix-phone-alerts',
    firestore: { rules: readFileSync(join(import.meta.dirname, '..', 'firestore.rules'), 'utf8') },
  })
})

afterAll(async () => {
  await testEnv?.cleanup()
})

beforeEach(async () => {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'experts/expert-1'), { name: 'Ada' })
    await setDoc(doc(context.firestore(), 'experts/expert-2'), { name: 'Grace' })
    await setDoc(doc(context.firestore(), 'settings/phoneAlerts'), { on: true, demoExpertId: 'expert-1' })
    await setDoc(doc(context.firestore(), 'expertPhones/expert-2'), { phone: '+15550000002', updatedAt: Timestamp.now() })
  })
})

const google = (uid: string) => testEnv.authenticatedContext(uid, { firebase: { sign_in_provider: 'google.com' } }).firestore()
const anonymous = (uid: string) => testEnv.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore()
const phone = (value = '+15550000001') => ({ phone: value, updatedAt: serverTimestamp() })

describe('the phone alerts switch', () => {
  test('anyone signed in reads it; nobody writes it from the app', async () => {
    await assertSucceeds(getDoc(doc(anonymous('learner-1'), 'settings/phoneAlerts')))
    await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'settings/phoneAlerts')))
    await assertFails(setDoc(doc(google('expert-1'), 'settings/phoneAlerts'), { on: false }))
  })
})

describe("an expert's mobile number", () => {
  test('the expert saves, reads and removes their own', async () => {
    const db = google('expert-1')
    await assertSucceeds(setDoc(doc(db, 'expertPhones/expert-1'), phone()))
    await assertSucceeds(getDoc(doc(db, 'expertPhones/expert-1')))
    await assertSucceeds(deleteDoc(doc(db, 'expertPhones/expert-1')))
  })

  test("nobody else reads or changes it, not another expert, a learner or the same id signed in anonymously", async () => {
    await assertFails(getDoc(doc(google('expert-1'), 'expertPhones/expert-2')))
    await assertFails(setDoc(doc(google('expert-1'), 'expertPhones/expert-2'), phone()))
    await assertFails(deleteDoc(doc(google('expert-1'), 'expertPhones/expert-2')))
    await assertFails(getDoc(doc(anonymous('expert-2'), 'expertPhones/expert-2')))
    await assertFails(getDoc(doc(google('learner-1'), 'expertPhones/learner-1')))
    await assertFails(setDoc(doc(google('learner-1'), 'expertPhones/learner-1'), phone()))
  })

  test('only a number in international form, at server time, with nothing else', async () => {
    const db = google('expert-1')
    for (const bad of [phone('5550000001'), phone('+0550000001'), phone('+1 555 000 0001'), { phone: '+15550000001', updatedAt: Timestamp.fromMillis(0) }, { ...phone(), extra: 1 }, { phone: '+15550000001' }]) {
      await assertFails(setDoc(doc(db, 'expertPhones/expert-1'), bad))
    }
  })
})

describe('the dashboard mark', () => {
  test('an expert marks only themselves, at server time', async () => {
    await assertSucceeds(setDoc(doc(google('expert-1'), 'expertPresence/expert-1'), { lastActiveAt: serverTimestamp() }))
    await assertFails(setDoc(doc(google('expert-1'), 'expertPresence/expert-2'), { lastActiveAt: serverTimestamp() }))
    await assertFails(setDoc(doc(google('expert-1'), 'expertPresence/expert-1'), { lastActiveAt: Timestamp.fromMillis(0) }))
    await assertFails(setDoc(doc(google('learner-1'), 'expertPresence/learner-1'), { lastActiveAt: serverTimestamp() }))
    await assertFails(getDoc(doc(google('expert-1'), 'expertPresence/expert-2')))
  })
})

describe('texts sent and counted', () => {
  test("are the server's alone", async () => {
    await assertFails(getDoc(doc(google('expert-1'), 'alerts/q-1')))
    await assertFails(setDoc(doc(google('expert-1'), 'alerts/q-1'), { status: 'sent' }))
    await assertFails(getDoc(doc(google('expert-1'), 'alertCounts/expert-1')))
    // Email alerts (#135): the mail documents (with the expert's address) and their counts too.
    for (const path of ['mail/q-1', 'emailAlerts/q-1', 'emailCounts/expert-1', 'learnerEmailCounts/learner-1']) {
      await assertFails(getDoc(doc(google('expert-1'), path)))
      await assertFails(setDoc(doc(anonymous('learner-1'), path), { to: 'someone@example.com' }))
    }
  })
})
