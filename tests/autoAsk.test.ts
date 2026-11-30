// The AI asking an expert by itself (#65): the choice and what happens when no saved answer fits.
import { expect, test } from 'vitest'
import {
  AUTO_ASK_LIMIT,
  AUTO_QUESTION,
  afterNoFit,
  JUDGE_QUESTION,
  manualSendBlocked,
  questionAfterNewCheck,
  readAutoAskChoice,
  writeAutoAskChoice,
} from '../src/autoAsk.ts'

function fakeStore() {
  const values = new Map<string, string>()
  return { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => void values.set(k, v) }
}

test('no choice until the learner makes one, then it is remembered', () => {
  const store = fakeStore()
  expect(readAutoAskChoice(store)).toBeNull()
  writeAutoAskChoice('on', store)
  expect(readAutoAskChoice(store)).toBe('on')
  writeAutoAskChoice('off', store)
  expect(readAutoAskChoice(store)).toBe('off')
})

test('storage that is missing, unreadable or holds something else counts as no choice', () => {
  expect(readAutoAskChoice(null)).toBeNull()
  const broken = {
    getItem: () => {
      throw new Error('blocked')
    },
    setItem: () => {
      throw new Error('blocked')
    },
  }
  expect(readAutoAskChoice(broken)).toBeNull()
  expect(() => writeAutoAskChoice('on', broken)).not.toThrow()
  const odd = fakeStore()
  odd.setItem('surtrix.askExpertsForMe.v2', 'yes')
  expect(readAutoAskChoice(odd)).toBeNull()
  // A yes to the older notice, which did not say the learner's message goes too, is asked again.
  const older = fakeStore()
  older.setItem('surtrix.askExpertsForMe', 'on')
  expect(readAutoAskChoice(older)).toBeNull()
})

test('an open question on the step blocks a new one, even under the limit', () => {
  expect(afterNoFit({ openOnStep: true, asked: 0 })).toBe('still-waiting')
  expect(afterNoFit({ openOnStep: true, asked: AUTO_ASK_LIMIT })).toBe('still-waiting')
})

test('at most 3 automatic questions per session', () => {
  expect(AUTO_ASK_LIMIT).toBe(3)
  expect(afterNoFit({ openOnStep: false, asked: 0 })).toBe('ask')
  expect(afterNoFit({ openOnStep: false, asked: 2 })).toBe('ask')
  expect(afterNoFit({ openOnStep: false, asked: 3 })).toBe('limit')
})

test('the automatic question fits the question rules and has no dashes', () => {
  expect(AUTO_QUESTION.length).toBeLessThanOrEqual(500)
  expect(AUTO_QUESTION).not.toMatch(/[\u2013\u2014]| - /)
})

test('an open manual panel stops the automatic question; an open question on the step still comes first (#69)', () => {
  expect(afterNoFit({ panelOpen: true, openOnStep: false, asked: 0 })).toBe('panel-open')
  expect(afterNoFit({ panelOpen: true, openOnStep: false, asked: 3 })).toBe('panel-open')
  expect(afterNoFit({ panelOpen: true, openOnStep: true, asked: 0 })).toBe('still-waiting')
  expect(afterNoFit({ panelOpen: false, openOnStep: false, asked: 0 })).toBe('ask')
})

test("the manual Send is off only while the AI's own question on the step is open and asking is on (#69)", () => {
  const judgeOpen = { origin: 'judge', status: 'open' }
  expect(manualSendBlocked('on', [judgeOpen])).toBe(true)
  expect(manualSendBlocked('off', [judgeOpen])).toBe(false)
  expect(manualSendBlocked(null, [judgeOpen])).toBe(false)
  expect(manualSendBlocked('on', [{ origin: 'judge', status: 'answered' }])).toBe(false)
  expect(manualSendBlocked('on', [{ origin: 'learner', status: 'open' }])).toBe(false)
  expect(manualSendBlocked('on', [])).toBe(false)
})

test("a new check keeps the learner's typed question, else the ready made one (#69)", () => {
  expect(questionAfterNewCheck(null)).toBe(JUDGE_QUESTION)
  expect(questionAfterNewCheck('')).toBe(JUDGE_QUESTION)
  expect(questionAfterNewCheck('   ')).toBe(JUDGE_QUESTION)
  expect(questionAfterNewCheck(JUDGE_QUESTION)).toBe(JUDGE_QUESTION)
  expect(questionAfterNewCheck('Which row is the long leg in?')).toBe('Which row is the long leg in?')
})

test('a picture too dark to show anything is never sent to an expert by the AI (Nov 30)', async () => {
  const { averageBrightness, tooDarkForExpert, TOO_DARK_TEXT } = await import('../src/autoAsk.ts')
  expect(averageBrightness([0, 0, 0, 255, 10, 10, 10, 255])).toBeCloseTo(5)
  expect(tooDarkForExpert(averageBrightness(new Array(32 * 18 * 4).fill(5)))).toBe(true)
  expect(tooDarkForExpert(averageBrightness(new Array(32 * 18 * 4).fill(120)))).toBe(false)
  expect(tooDarkForExpert(null)).toBe(false)
  expect(TOO_DARK_TEXT).not.toMatch(/[\u2013\u2014]/)
})
