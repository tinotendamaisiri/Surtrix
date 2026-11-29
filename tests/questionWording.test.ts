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
      ['send this to an expert, is my wiring right', 'Is my wiring right?'],
      ['check with an expert if I am doing this right', 'Am I doing this right?'],
      ['ask an expert to check my wiring', 'Can you check my wiring?'],
      ['Ask a technician to look at my board', 'Can you look at my board?'],
      ['ask the expert if I need to solder this', 'Do I need to solder this?'],
      ['ask the expert if this needs to be soldered', 'Does this need to be soldered?'],
      ['ask the expert if the red LED is backwards', 'Is the red LED backwards?'],
      ['ask the expert: my LED will not light!', 'My LED will not light!'],
      ['ask the expert if I can use pliers.', 'Can I use pliers?'],
      ['ask the expert: my LED will not light', 'My LED will not light'],
      ['pass this to an expert: which way round does the LED go', 'Which way round does the LED go?'],
      ['ask the expert, does not work', 'Does not work'],
    ]
    for (const [typed, shown] of cases) expect(shownQuestion(typed), typed).toBe(shown)
  })

  test('a question with no request phrase, or only one, shows as typed', () => {
    for (const typed of [
      'Can I use pliers?',
      'which leg is positive',
      'I want an expert to check my wiring',
      'ask the expert',
      'The expert said to use row 10',
      // Cases that can not be made into a clean question show exactly as typed.
      "ask the expert's opinion on the resistor",
      'ask the person who wrote this skill',
      'ask the expert if I did this right',
      'talk to an expert about my board',
      'ask the expert about the resistor',
      'ask the expert if I can use pliers. My LED is off.',
      'ask an expert, please.',
      'Ask an expert, thanks',
      'ask the expert: ?',
      'ask the expert if the resistor that is in row 5 is right',
      'ask an expert, thank you',
    ]) {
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
