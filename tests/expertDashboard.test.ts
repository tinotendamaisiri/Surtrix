import { describe, expect, test } from 'vitest'
import { answeredLine, learnersHelped, skillsInTab, stepsLine, tabCounts, timeAgo, tradeLine, dashboardTitle, newQuestions, notificationText } from '../src/expertDashboard.ts'
import { photoUrlOf, savedAnswerFromDocument } from '../src/savedAnswerPick.ts'
const skill = (id: string, published: boolean) => ({ id, published })
const skills = [skill('a', true), skill('b', false), skill('c', true)]

describe('your skills', () => {
  test('All, Published and Drafts, with their counts', () => {
    expect(skillsInTab(skills, 'all').map((s) => s.id)).toEqual(['a', 'b', 'c'])
    expect(skillsInTab(skills, 'published').map((s) => s.id)).toEqual(['a', 'c'])
    expect(skillsInTab(skills, 'drafts').map((s) => s.id)).toEqual(['b'])
    expect(tabCounts(skills)).toEqual({ all: 3, published: 2, drafts: 1 })
  })

  test('the card lines leave out what is not known', () => {
    expect(stepsLine(6, 20)).toBe('6 steps · 20 min')
    expect(stepsLine(1)).toBe('1 step')
    expect(tradeLine('Soldering', 'Beginner')).toBe('Soldering · Beginner')
    expect(tradeLine(undefined, 'Beginner')).toBe('Beginner')
    expect(tradeLine()).toBe('')
  })
})

describe('stats and times', () => {
  test('learners helped counts each learner once', () => {
    expect(learnersHelped([{ learnerId: 'l1' }, { learnerId: 'l2' }, { learnerId: 'l1' }, { learnerId: '' }])).toBe(2)
  })

  test('time ago', () => {
    const now = new Date('2026-11-26T12:00:00Z')
    const ago = (ms: number) => timeAgo(new Date(now.getTime() - ms), now)
    expect(ago(20_000)).toBe('just now')
    expect(ago(2 * 60_000)).toBe('2 min ago')
    expect(ago(3 * 3_600_000)).toBe('3 h ago')
    expect(ago(26 * 3_600_000)).toBe('1 day ago')
    expect(ago(3 * 86_400_000)).toBe('3 days ago')
    expect(timeAgo(null, now)).toBe('')
  })
})

describe('answer photos for learners', () => {
  const bytes = { toBase64: () => 'AAEC' }

  test('a saved answer with a photo carries it as a JPEG data URL', () => {
    const answer = savedAnswerFromDocument('q1', { question: 'Which row?', answer: 'Row 10.', expertName: 'Tino', photo: bytes })
    expect(answer?.photoUrl).toBe('data:image/jpeg;base64,AAEC')
  })

  test('a saved answer without one has no photo', () => {
    const answer = savedAnswerFromDocument('q1', { question: 'Which row?', answer: 'Row 10.', expertName: 'Tino', photo: 'not bytes' })
    expect(answer).not.toHaveProperty('photoUrl')
    expect(photoUrlOf(undefined)).toBeUndefined()
  })
})

describe('new question alerts on the dashboard (#134)', () => {
  test('the tab title counts the open questions', () => {
    expect(dashboardTitle(0)).toBe('Surtrix Tech expert')
    expect(dashboardTitle(3)).toBe('(3) Surtrix Tech expert')
  })

  test('questions already waiting when the page opens are not new; later ones are, once each', () => {
    const q = (id: string) => ({ id })
    expect(newQuestions(null, [q('a'), q('b')])).toEqual([])
    expect(newQuestions(new Set(['a', 'b']), [q('a'), q('b'), q('c')])).toEqual([q('c')])
    expect(newQuestions(new Set(['a', 'b', 'c']), [q('b'), q('c')])).toEqual([])
    expect(newQuestions(new Set(['b']), [q('d'), q('b'), q('e')])).toEqual([q('d'), q('e')])
  })

  test("the notification shows the learner's question without their request phrase (#141)", () => {
    expect(notificationText({ skillTitle: 'Light an LED', stepNumber: 1, question: 'ask the expert if I can use pliers' }).body).toBe('Can I use pliers?')
  })

  test('the notification names the skill and step, and shows the question', () => {
    expect(notificationText({ skillTitle: 'Light an LED', stepNumber: 2, question: 'Is the resistor in the right row?' })).toEqual({
      title: 'New question: Light an LED, step 2',
      body: 'Is the resistor in the right row?',
    })
  })
})

describe('who answered a question (Nov 29)', () => {
  test('the card and the panel say who answered and when, wherever they answered', () => {
    const now = new Date(Date.UTC(2026, 10, 30, 12))
    expect(answeredLine('Tino', new Date(now.getTime() - 2 * 60_000), now)).toBe('Answered by Tino · 2 min ago')
    expect(answeredLine('Tino', null, now)).toBe('Answered by Tino')
    expect(answeredLine(' ', new Date(now.getTime() - 30_000), now)).toBe('Answered by an expert · just now')
  })
})
