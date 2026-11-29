// The Admin SDK, from this package's own dependencies, for the functions and their tests
// (tests/phoneAlerts.emulator.test.ts), so both use one copy of its Firestore classes.
export { deleteApp, initializeApp } from 'firebase-admin/app'
export { getFirestore, Timestamp } from 'firebase-admin/firestore'
