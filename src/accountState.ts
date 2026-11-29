// Optional learner accounts (#116): what the header shows for the signed in user, and
// what the page says when a Google account that already uses Surtrix is picked. No
// Firebase calls here; account.ts does those.

export type Account =
  | { state: 'checking' }
  // Nobody signed in yet, or this browser's anonymous learner.
  | { state: 'guest' }
  | { state: 'google'; userId: string; name: string }

// The parts of a Firebase user this reads, so tests can pass plain objects.
export type UserLike = {
  uid: string
  isAnonymous: boolean
  displayName: string | null
  email: string | null
  providerData: readonly { providerId: string; displayName: string | null; email: string | null }[]
}

const GOOGLE = 'google.com'

export function isGoogle(user: UserLike | null): boolean {
  return !!user && user.providerData.some((p) => p.providerId === GOOGLE)
}

// The name shown next to Sign out: the account's name, else the Google profile's name,
// else its email, else a plain word.
export function accountFromUser(user: UserLike | null): Account {
  if (!user || !isGoogle(user)) return { state: 'guest' }
  const google = user.providerData.find((p) => p.providerId === GOOGLE)
  const name = [user.displayName, google?.displayName, user.email, google?.email].find((n) => n && n.trim())?.trim()
  return { state: 'google', userId: user.uid, name: name ?? 'Signed in' }
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

// What switching to an existing Google account leaves behind in this browser, in plain
// words. null: the count could not be read.
export function leftBehindText(skills: number | null, questions: number | null): string {
  if (skills === null || questions === null) {
    return 'Anything you made in this browser as a guest stays with the guest if you switch: it does not move to your Google account, and you will not see it again.'
  }
  const made = [skills > 0 ? `made ${count(skills, 'skill', 'skills')}` : '', questions > 0 ? `asked ${count(questions, 'question', 'questions')}` : '']
    .filter(Boolean)
    .join(' and ')
  if (!made) return 'You have not made anything in this browser as a guest, so nothing stays behind.'
  const one = skills + questions === 1
  return one
    ? `You ${made} in this browser as a guest. If you switch, it stays with the guest: it does not move to your Google account, and you will not see it again.`
    : `You ${made} in this browser as a guest. If you switch, they stay with the guest: they do not move to your Google account, and you will not see them again.`
}
