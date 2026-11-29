import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { shownQuestion } from '../src/questionWording.ts'
import { shownQuestion as emailQuestion } from '../functions/src/questionWording.ts'

describe("how an expert sees a learner's question (#141)", () => {
  test('the request phrase goes, and the question reads as a question', () => {
    const cases: [string, string][] = [
      ['ask the expert if I can use pliers', 'Can I use pliers?'],
      ['Ask an expert whether I should solder this', 'Should I solder this?'],
      ['please ask the expert if it is ok to use 9 V', 'Is it ok to use 9 V?'],
      ['can you ask a real expert if the LED is backwards?', 'Is the LED backwards?'],
      ['ask the expert: which row does the resistor go in', 'Which row does the resistor go in?'],
      ['ask the expert about the resistor', 'What about the resistor?'],
      ['send this to an expert, is my wiring right', 'Is my wiring right?'],
      ['check with an expert if I am doing this right', 'Am I doing this right?'],
    ]
    for (const [typed, shown] of cases) expect(shownQuestion(typed), typed).toBe(shown)
  })

  test('a question with no request phrase, or only one, shows as typed', () => {
    for (const typed of ['Can I use pliers?', 'which leg is positive', 'I want an expert to check my wiring', 'ask the expert', 'The expert said to use row 10']) {
      expect(shownQuestion(typed), typed).toBe(typed)
    }
  })

  test('the email and the dashboard word it the same: the two files match', () => {
    const app = readFileSync(join(import.meta.dirname, '..', 'src', 'questionWording.ts'), 'utf8')
    const functions = readFileSync(join(import.meta.dirname, '..', 'functions', 'src', 'questionWording.ts'), 'utf8')
    expect(functions).toBe(app)
    expect(emailQuestion('ask the expert if I can use pliers')).toBe('Can I use pliers?')
  })
})
