// Optional learner accounts (#116). Anonymous use stays as it was. Signing in with Google
// links this browser's anonymous learner to the Google account, so the same user keeps
// its skills, questions and draft count. A Google account that already uses Surtrix can
// not be linked: the page asks before switching to it, because what the guest made stays
// with the guest. Signing in never makes anyone an expert: only an experts entry does.
import {
  GoogleAuthProvider,
  linkWithPopup,
  onIdTokenChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type OAuthCredential,
} from 'firebase/auth'
import { collection, getCountFromServer, query, where } from 'firebase/firestore'
import { auth, db } from './firebase'
import { accountFromUser, type Account } from './accountState.ts'

// Calls onChange with the account now and whenever it changes, a link included (a link
// keeps the user id, so onAuthStateChanged would not report it). Returns a function that
// stops listening.
export function watchAccount(onChange: (account: Account) => void): () => void {
  return onIdTokenChanged(auth, (user) => onChange(accountFromUser(user)))
}

export type GoogleSignIn =
  | { kind: 'signed-in' }
  | { kind: 'cancelled' }
  // The Google account already uses Surtrix and the guest made something here. credential
  // is null when Google's answer did not carry one; switching then opens the popup again.
  // skills and questions are null when they could not be counted.
  | { kind: 'existing'; credential: OAuthCredential | null; skills: number | null; questions: number | null }

function errorCode(e: unknown): string {
  return (e as { code?: string }).code ?? ''
}

function cancelled(e: unknown): boolean {
  return ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'].includes(errorCode(e))
}

// What this browser's guest made: their skills and questions, counted on the server.
async function guestCounts(userId: string): Promise<{ skills: number; questions: number }> {
  const [skills, questions] = await Promise.all([
    getCountFromServer(query(collection(db, 'skills'), where('creatorId', '==', userId))),
    getCountFromServer(query(collection(db, 'questions'), where('learnerId', '==', userId))),
  ])
  return { skills: skills.data().count, questions: questions.data().count }
}

// Must run from a click (the popup). A guest is linked; nobody signed in signs in.
export async function signInWithGoogle(): Promise<GoogleSignIn> {
  await auth.authStateReady()
  const guest = auth.currentUser
  const provider = new GoogleAuthProvider()
  try {
    if (guest?.isAnonymous) await linkWithPopup(guest, provider)
    else await signInWithPopup(auth, provider)
    return { kind: 'signed-in' }
  } catch (e) {
    if (cancelled(e)) return { kind: 'cancelled' }
    if (!guest || errorCode(e) !== 'auth/credential-already-in-use') throw e
    const credential = GoogleAuthProvider.credentialFromError(e as Parameters<typeof GoogleAuthProvider.credentialFromError>[0])
    // A count that fails still asks, in general words.
    const made = await guestCounts(guest.uid).catch((countError: unknown) => {
      console.error('Could not count what the guest made', countError)
      return { skills: null, questions: null }
    })
    if (made.skills === 0 && made.questions === 0 && credential) {
      await signInWithCredential(auth, credential)
      return { kind: 'signed-in' }
    }
    return { kind: 'existing', credential, ...made }
  }
}

// Leaves the guest and signs in to the existing Google account. Must run from a click
// when credential is null (the popup).
export async function switchToGoogle(credential: OAuthCredential | null): Promise<boolean> {
  try {
    if (credential) await signInWithCredential(auth, credential)
    else await signInWithPopup(auth, new GoogleAuthProvider())
    return true
  } catch (e) {
    if (cancelled(e)) return false
    throw e
  }
}

// After signing out, the next page that needs a learner makes a new guest.
export function signOutAccount(): Promise<void> {
  return signOut(auth)
}
