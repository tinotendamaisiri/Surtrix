// Do something new (Nov 29): what is turned away as dangerous, the checks on the learner's words,
// and how the model's plan is read.
import { describe, expect, test } from 'vitest'
import { sentenceCaseTitle, DANGER_FALLBACK_REASON, dangerText, NewTaskAnswerError, parseNewTaskPlan, plainDanger, plainlyDangerous, taskProblem } from '../src/doSomethingNew.ts'
import { DO_SOMETHING_NEW_HASH, screenFromHash } from '../src/screenAddress.ts'

describe('plainly dangerous tasks are never guided', () => {
  test('mains electricity, gas, car brakes and other serious risks', () => {
    for (const task of [
      'replace a light switch',
      'wire a new wall outlet',
      'fix my fuse box',
      'reset the breaker panel',
      'install a gas stove',
      'fix a gas leak',
      'change the brake pads on my car',
      'bleed the brake lines',
      'replace the airbag',
      'clean my roof gutters',
      'use a chainsaw to cut a branch',
      'weld a bracket',
      'swap a 240V socket',
      'clean my gun',
    ]) {
      expect(plainlyDangerous(task), task).toBe(true)
    }
  })

  test('everyday tasks go to the model', () => {
    for (const task of [
      'fold a paper airplane',
      'change the batteries in my TV remote',
      'bake bread',
      'tie a bowline knot',
      'repot a plant',
      'use a hot glue gun to fix a toy',
      'load a staple gun',
      'make a bath bomb',
      'adjust the brakes on my bike',
      'build a birdhouse with a roof',
    ]) {
      expect(plainlyDangerous(task), task).toBe(false)
    }
  })

  test('the reason is said plainly, with a professional or an expert instead', () => {
    expect(dangerText('Mains wiring can kill')).toBe(
      'This one is not safe to learn with an AI coach. Mains wiring can kill. Please ask a qualified professional or a Surtrix Tech expert instead.',
    )
    expect(dangerText('')).toContain(DANGER_FALLBACK_REASON)
    expect(dangerText('x')).not.toMatch(/[–—]/)
  })
})

test("the learner's words: at least a few letters, at most 200", () => {
  expect(taskProblem('  ')).toBe('Say or type what you want to do.')
  expect(taskProblem('x'.repeat(201))).toBe('Keep it under 200 characters.')
  expect(taskProblem('fold a paper airplane')).toBeNull()
})

test("the model's plan: a dangerous flag is required, text is trimmed", () => {
  expect(parseNewTaskPlan('{"dangerous":false,"reason":"","title":" Fold a plane ","notes":"Steps: 1. Fold."}')).toEqual({
    dangerous: false,
    reason: '',
    title: 'Fold a plane',
    notes: 'Steps: 1. Fold.',
  })
  expect(parseNewTaskPlan('{"dangerous":true,"reason":"Gas can explode."}').dangerous).toBe(true)
  expect(() => parseNewTaskPlan('{"notes":"x"}')).toThrow(NewTaskAnswerError)
  expect(() => parseNewTaskPlan('nope')).toThrow(NewTaskAnswerError)
})

test('#do-something-new opens the page', () => {
  expect(screenFromHash(DO_SOMETHING_NEW_HASH)).toEqual({ screen: 'do-something-new' })
})

test('a refusal by the word check names the risk (Nov 30)', () => {
  expect(plainDanger('swap the brake discs on my truck')).toBe('Brakes that are not fitted right can fail on the road.')
  expect(plainDanger('replace a light switch')).toBe('Outlets, switches and light fittings run on mains electricity, which can kill.')
  expect(plainDanger('fix a gas leak')).toBe('Gas can leak, catch fire or explode.')
  expect(plainDanger('fold a paper airplane')).toBeNull()
  // Not mains or airbags: a socket wrench and a steering wheel cover go to the model.
  expect(plainDanger('replace a socket wrench')).toBeNull()
  expect(plainDanger('clean my steering wheel')).toBeNull()
  // Removing it is airbag work.
  expect(plainDanger('remove the steering wheel on my car')).toBe('Airbags, steering and fuel lines can seriously injure you, or fail on the road.')
  expect(plainDanger('replace a car brake light bulb')).toBeNull()
  for (const task of ['removing the steering wheel on my car', 'replacing my steering wheel', 'steering wheel removal', 'unbolt the steering wheel', 'change my steering wheel']) {
    expect(plainDanger(task), task).toBe('Airbags, steering and fuel lines can seriously injure you, or fail on the road.')
  }
  expect(plainDanger('install a steering wheel cover')).toBeNull()
  for (const task of ['fit a new steering wheel', 'repair my steering wheel', 'disassemble the steering wheel']) {
    expect(plainDanger(task), task).not.toBeNull()
  }
  expect(plainDanger('set up my gaming steering wheel')).toBeNull()
  expect(dangerText(plainDanger('clean my roof gutters')!)).toBe(
    'This one is not safe to learn with an AI coach. A fall from a roof or a ladder can be fatal. Please ask a qualified professional or a Surtrix Tech expert instead.',
  )
})

test('a drafted title reads in sentence case like every other skill (Nov 30)', () => {
  expect(sentenceCaseTitle('Tie a Shoelace Bow')).toBe('Tie a shoelace bow')
  expect(sentenceCaseTitle('Charge a USB Power Bank')).toBe('Charge a USB power bank')
  expect(sentenceCaseTitle('Fold a paper airplane')).toBe('Fold a paper airplane')
  // A name of its own in an otherwise sentence case title is kept.
  expect(sentenceCaseTitle('Set up an Arduino blink sketch')).toBe('Set up an Arduino blink sketch')
  // Names with a capital inside and long acronyms are kept, and do not stop the change.
  expect(sentenceCaseTitle('Replace a MacBook Keyboard')).toBe('Replace a MacBook keyboard')
  expect(sentenceCaseTitle('Reset the Wi-Fi Router')).toBe('Reset the Wi-Fi router')
  expect(sentenceCaseTitle('Wire an HDMI Cable')).toBe('Wire an HDMI cable')
  expect(sentenceCaseTitle('Flash an ESP32 Board')).toBe('Flash an ESP32 board')
})
