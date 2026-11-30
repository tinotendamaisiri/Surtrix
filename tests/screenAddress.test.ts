// Which screen each address hash opens (see Contracts in the build plan).
import { expect, test } from 'vitest'
import { coachHash, screenFromHash } from '../src/screenAddress.ts'

test('no hash, or a bare #, opens home', () => {
  expect(screenFromHash('')).toEqual({ screen: 'home' })
  expect(screenFromHash('#')).toEqual({ screen: 'home' })
})

test('#coach/{skillId} opens the coach for that skill', () => {
  expect(screenFromHash('#coach/sample-led')).toEqual({ screen: 'coach', skillId: 'sample-led' })
})

test('a coach address with no skill id, or more after it, opens home', () => {
  expect(screenFromHash('#coach/')).toEqual({ screen: 'home' })
  expect(screenFromHash('#coach')).toEqual({ screen: 'home' })
  expect(screenFromHash('#coach/sample-led/2')).toEqual({ screen: 'home' })
})

test('#new-skill opens New skill', () => {
  expect(screenFromHash('#new-skill')).toEqual({ screen: 'new-skill' })
})

test('#capture-test opens the capture test page in local development only (#158)', () => {
  expect(screenFromHash('#capture-test', true)).toEqual({ screen: 'capture-test' })
  expect(screenFromHash('#capture-test', false)).toEqual({ screen: 'home' })
})

test("a phone alert's link opens the dashboard on its question (#129), and a broken one does not crash", () => {
  expect(screenFromHash('#expert/q/q-1')).toEqual({ screen: 'expert', questionId: 'q-1' })
  expect(screenFromHash('#expert/q/q%201')).toEqual({ screen: 'expert', questionId: 'q 1' })
  expect(screenFromHash('#expert/q/%E0%A4%A')).toEqual({ screen: 'expert', questionId: '%E0%A4%A' })
  expect(screenFromHash('#expert/q/')).toEqual({ screen: 'home' })
})

test('#expert opens the expert dashboard', () => {
  expect(screenFromHash('#expert')).toEqual({ screen: 'expert' })
  expect(screenFromHash('#experts')).toEqual({ screen: 'home' })
})

test('#skills and #skills/mine open the Skills page on their tab (#83)', () => {
  expect(screenFromHash('#skills')).toEqual({ screen: 'skills', tab: 'all' })
  expect(screenFromHash('#skills/mine')).toEqual({ screen: 'skills', tab: 'mine' })
  expect(screenFromHash('#skills/')).toEqual({ screen: 'home' })
  expect(screenFromHash('#skills/other')).toEqual({ screen: 'home' })
})

test('#how-it-works opens home scrolled to How it works (#83)', () => {
  expect(screenFromHash('#how-it-works')).toEqual({ screen: 'home', section: 'how' })
})

test('any other hash opens home', () => {
  expect(screenFromHash('#something-else')).toEqual({ screen: 'home' })
  expect(screenFromHash('#Capture-Test')).toEqual({ screen: 'home' })
  expect(screenFromHash('#capture-tests')).toEqual({ screen: 'home' })
})

test('coachHash makes the address screenFromHash reads back', () => {
  expect(screenFromHash(coachHash('sample-led'))).toEqual({ screen: 'coach', skillId: 'sample-led' })
})
