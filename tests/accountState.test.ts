import { describe, expect, test } from 'vitest'
import { accountFromUser, isGoogle, leftBehindText, type UserLike } from '../src/accountState.ts'

const guest: UserLike = { uid: 'u1', isAnonymous: true, displayName: null, email: null, providerData: [] }
const google = (changes: Partial<UserLike> = {}, profile: { displayName?: string | null; email?: string | null } = {}): UserLike => ({
  uid: 'u1',
  isAnonymous: false,
  displayName: 'Ada Lovelace',
  email: 'ada@example.com',
  providerData: [{ providerId: 'google.com', displayName: profile.displayName ?? null, email: profile.email ?? null }],
  ...changes,
})

describe('the account in the header (#116)', () => {
  test('nobody signed in, or an anonymous learner, is a guest', () => {
    expect(accountFromUser(null)).toEqual({ state: 'guest' })
    expect(accountFromUser(guest)).toEqual({ state: 'guest' })
    expect(isGoogle(guest)).toBe(false)
  })

  test('a guest linked to Google keeps its user id and shows its name', () => {
    expect(accountFromUser(google())).toEqual({ state: 'google', userId: 'u1', name: 'Ada Lovelace' })
  })

  test('the name falls back to the Google profile, then the email, then a plain word', () => {
    expect(accountFromUser(google({ displayName: null }, { displayName: 'Ada L' }))).toMatchObject({ name: 'Ada L' })
    expect(accountFromUser(google({ displayName: '  ' }))).toMatchObject({ name: 'ada@example.com' })
    expect(accountFromUser(google({ displayName: null, email: null }, { email: 'p@example.com' }))).toMatchObject({ name: 'p@example.com' })
    expect(accountFromUser(google({ displayName: null, email: null }))).toMatchObject({ name: 'Signed in' })
  })

  test('another provider alone is not a Google account', () => {
    const other = google({ providerData: [{ providerId: 'password', displayName: null, email: null }] })
    expect(accountFromUser(other)).toEqual({ state: 'guest' })
  })
})

describe('what switching leaves behind (#116)', () => {
  test('nothing made still says so, for when the dialog has to ask', () => {
    expect(leftBehindText(0, 0)).toBe('You have not made anything in this browser as a guest, so nothing stays behind.')
  })

  test('counts skills and questions in plain words', () => {
    expect(leftBehindText(1, 0)).toBe(
      'You made 1 skill in this browser as a guest. If you switch, it stays with the guest: it does not move to your Google account, and you will not see it again.',
    )
    expect(leftBehindText(2, 1)).toBe(
      'You made 2 skills and asked 1 question in this browser as a guest. If you switch, they stay with the guest: they do not move to your Google account, and you will not see them again.',
    )
    expect(leftBehindText(0, 3)).toMatch(/^You asked 3 questions in this browser/)
  })

  test('counts that could not be read still say what happens', () => {
    expect(leftBehindText(null, null)).toMatch(/^Anything you made in this browser as a guest stays with the guest/)
  })
})
