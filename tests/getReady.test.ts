// Get ready, before step 1: what is looked for, how the model's answer is read, what the
// coach says, and the learner's commands.
import { describe, expect, test } from 'vitest'
import { entrySpeech } from '../src/coachVoice.ts'
import { chatPreview, type ChatEntry } from '../src/chat.ts'
import { demoSkill } from '../src/demoSkill.ts'
import {
  missingItems,
  missingSpeech,
  parseReadyAnswer,
  READY_ALL_SEEN,
  READY_ASK,
  READY_FAILED,
  READY_LIMIT,
  READY_MAX_ITEMS,
  READY_NO_PICTURE,
  readyCommand,
  readyItems,
  inSentence,
  safeAlternative,
  withoutPowerSwaps,
  readyPrompt,
  ReadyAnswerError,
  startSpeech,
} from '../src/getReady.ts'

const steps = demoSkill.steps.map((s, i) => ({ ...s, id: `step-${i + 1}` }))
const drillSkill = {
  title: 'Hang a shelf',
  toolDetails: [{ name: 'Drill', alternative: 'A screwdriver works for these screws' }, { name: 'Spirit level' }],
  steps: [
    { id: 's1', title: 'Mark', instruction: 'Mark the holes.', parts: ['Shelf', 'screws'], tools: ['pencil', 'drill'], doneWhen: 'Marked.' },
    { id: 's2', title: 'Fix', instruction: 'Screw it on.', parts: ['Screws', 'bracket'], tools: ['Screwdriver'], doneWhen: 'Fixed.' },
  ],
}

describe('what Get ready looks for', () => {
  test("the skill's tools with their stored alternatives, then its steps' tools and parts, each once", () => {
    expect(readyItems(drillSkill)).toEqual([
      { name: 'Drill', kind: 'tool', alternative: 'A screwdriver works for these screws' },
      { name: 'Spirit level', kind: 'tool' },
      { name: 'pencil', kind: 'tool' },
      { name: 'Screwdriver', kind: 'tool' },
      { name: 'Shelf', kind: 'part' },
      { name: 'screws', kind: 'part' },
      { name: 'bracket', kind: 'part' },
    ])
  })

  test("the demo skill's six parts; a skill with nothing listed has nothing to look for", () => {
    expect(readyItems({ steps }).map((i) => i.name)).toEqual(['breadboard', 'LED', '220 or 330 ohm resistor', 'jumper wire', 'power module', 'USB cable'])
    expect(readyItems({ steps: [{ ...steps[0]!, parts: [], tools: [] }] })).toEqual([])
  })

  test('at most a set number of items, so one check stays one small call', () => {
    const many = Array.from({ length: 50 }, (_, i) => `part ${i}`)
    expect(readyItems({ steps: [{ ...steps[0]!, parts: many }] })).toHaveLength(READY_MAX_ITEMS)
  })

  test('the prompt names the skill, its steps and the items, and treats them as data', () => {
    const prompt = readyPrompt({ title: demoSkill.title, steps }, readyItems({ steps }))
    expect(prompt).toContain('Skill: Light an LED with a resistor')
    expect(prompt).toContain('1. Place the LED:')
    expect(prompt).toContain('USB cable (part)')
  })
})

describe("reading the model's answer", () => {
  const items = readyItems(drillSkill)
  const answer = (list: unknown[]) => JSON.stringify({ items: list })

  test('only listed items count, each once; one the model left out counts as seen', () => {
    const findings = parseReadyAnswer(
      answer([
        { name: 'drill', seen: false, alternative: 'Use a hand drill.' },
        { name: 'Drill', seen: true, alternative: '' },
        { name: 'Hammer', seen: false, alternative: 'x' },
        { name: 'bracket', seen: false, alternative: '' },
      ]),
      items,
    )
    expect(findings.find((f) => f.name === 'Drill')).toEqual({ name: 'Drill', seen: false, alternative: 'Use a hand drill.' })
    expect(findings.find((f) => f.name === 'bracket')?.seen).toBe(false)
    expect(findings.find((f) => f.name === 'pencil')?.seen).toBe(true)
    expect(findings.some((f) => f.name === 'Hammer')).toBe(false)
  })

  test('an answer that is not JSON or has no list is refused', () => {
    expect(() => parseReadyAnswer('not json', items)).toThrow(ReadyAnswerError)
    expect(() => parseReadyAnswer('{"missing":[]}', items)).toThrow(ReadyAnswerError)
  })

  test("the skill's stored alternative comes first, then the model's; none means no safe alternative", () => {
    const findings = parseReadyAnswer(
      answer([
        { name: 'Drill', seen: false, alternative: 'A hand drill.' },
        { name: 'Spirit level', seen: false, alternative: 'A phone level app works.' },
        { name: 'bracket', seen: false, alternative: 'None' },
        { name: 'pencil', seen: true, alternative: '' },
      ]),
      items,
    )
    expect(missingItems(items, findings)).toEqual([
      { name: 'Drill', alternative: 'A screwdriver works for these screws' },
      { name: 'Spirit level', alternative: 'A phone level app works.' },
      { name: 'bracket', alternative: null },
    ])
  })
})

describe('what the coach says', () => {
  test('names each missing item with what to use instead, or says plainly there is none, then the choices', () => {
    expect(
      missingSpeech([
        { name: 'drill', alternative: 'a screwdriver works for these screws' },
        { name: 'USB cable', alternative: null },
      ]),
    ).toBe(
      "I can't see everything yet. No drill? A screwdriver works for these screws. No USB cable? I don't know a safe alternative here, so get one before you start. Say \"check again\" when you have it, \"ready\" to start, or \"skip\".",
    )
    expect(missingSpeech([])).toBe(READY_ALL_SEEN)
  })

  test("the line before step 1 names the skill's wear badges only", () => {
    expect(startSpeech(['safety-glasses', 'electricity'])).toBe(
      "Let's get started. Make sure your safety kit is on: safety glasses for this one.",
    )
    expect(startSpeech(['gloves', 'safety-glasses'])).toBe(
      "Let's get started. Make sure your safety kit is on: safety glasses and gloves for this one.",
    )
    expect(startSpeech(['electricity'])).toBe("Let's get started.")
    expect(startSpeech(undefined)).toBe("Let's get started.")
  })

  test('every line is said and shown in the chat, except "checking"; none has a dash', () => {
    const line = (text: string, checking = false): ChatEntry => ({ id: 'g', at: 1, kind: 'get-ready', stepId: 's1', text, checking })
    expect(entrySpeech(line(READY_ASK))).toBe(READY_ASK)
    expect(entrySpeech(line('Checking your bench…', true))).toBeNull()
    expect(chatPreview([line(READY_ASK)], 's1')).toBe(READY_ASK)
    for (const text of [READY_ASK, READY_FAILED, READY_LIMIT, READY_NO_PICTURE, READY_ALL_SEEN, missingSpeech([{ name: 'x', alternative: null }])]) {
      expect(text).not.toMatch(/[–—]| - /)
    }
  })
})

describe("the learner's commands", () => {
  test('"check again", "ready" and "skip", in any case and with punctuation or a polite word', () => {
    expect(readyCommand('Check again')).toBe('check again')
    expect(readyCommand('check again please.')).toBe('check again')
    expect(readyCommand('OK, ready!')).toBe('ready')
    expect(readyCommand("I'm ready")).toBe('ready')
    expect(readyCommand('Skip')).toBe('skip')
    expect(readyCommand('skip it')).toBe('skip')
  })

  test('a longer sentence or anything else is not a command', () => {
    expect(readyCommand("I'm ready to ask about the resistor")).toBeNull()
    expect(readyCommand('can I skip step 2')).toBeNull()
    expect(readyCommand('constructor')).toBeNull()
    expect(readyCommand('')).toBeNull()
  })
})

test('a power swap for a power part is never offered, whoever wrote it; other substitutes stay (Nov 30)', () => {
  // Seen on staging for the LED demo's 5 V power module.
  expect(safeAlternative('power module', 'A 9V battery with a snap connector works for power, it just requires careful wiring.')).toBeNull()
  for (const alt of [
    'Two AA batteries work.',
    'A 12 volt adapter works.',
    'Use a bench power supply.',
    'A USB powerbank works.',
    'Plug it into an outlet.',
    'Use two AA cells.',
    'A CR2032 works.',
    'A phone charger works.',
    'A DC adapter works.',
    'A wall wart works.',
    'Use your laptop USB port.',
    'A power-supply works.',
    'Plug it into the wall.',
    'A bench supply works.',
    'A USB adapter works.',
    'Use a USB port on your laptop.',
    'A LiPo pack works.',
    'Use 4 AAs.',
    'A Li-ion cell from an old vape works.',
    'Four AA in a holder work.',
    'A power brick works.',
    'A USB power pack works.',
    'Use a USB-C port.',
    'A lab supply works.',
    'Power it from your laptop.',
    'Cut the cord off an old lamp and wire it in.',
    'A power cord from an old appliance works.',
    'An extension lead works.',
  ]) {
    expect(safeAlternative('power module', alt), alt).toBeNull()
  }
  expect(safeAlternative('USB cable', 'A phone charging cable works for this connection.')).toBe('A phone charging cable works for this connection.')
  // A charger's cable is a cable, not a charger (seen overnight for the demo's USB cable).
  expect(safeAlternative('USB cable', 'A phone charger cable works.')).toBe('A phone charger cable works.')
  expect(safeAlternative('USB cable', 'A spare charger cord works.')).toBe('A spare charger cord works.')
  expect(safeAlternative('USB cable', 'Plug a phone charger into the module.')).toBeNull()
  expect(safeAlternative('USB cable', "A charger's cable works.")).toBe("A charger's cable works.")
  // For a power part that is not a cable, a charger's cable means powering it from a charger.
  expect(safeAlternative('power module', 'A phone charger cable works.')).toBeNull()
  expect(safeAlternative('5V power supply', 'Use a USB charger lead to power it.')).toBeNull()
  // A power cable is not a data cable: a laptop charger (often 19 V) is never its substitute.
  expect(safeAlternative('DC power cable', 'A laptop charger lead works.')).toBeNull()
  expect(safeAlternative('power cord', 'Your laptop charger cord works.')).toBeNull()
  expect(safeAlternative('USB cable', 'A spare USB cord works.')).toBe('A spare USB cord works.')
  // A USB to barrel plug cable carries power to a jack a laptop charger also fits.
  expect(safeAlternative('USB to barrel jack cable', 'A laptop charger cable works.')).toBeNull()
  // Not a power part: a cordless battery drill or a voltage tester is a fine substitute.
  expect(safeAlternative('drill', 'A cordless battery drill works.')).toBe('A cordless battery drill works.')
  expect(safeAlternative('power drill', 'A cordless drill with its own battery works.')).toBe('A cordless drill with its own battery works.')
  // What Do something new saves and the Workspace tools list shows.
  expect(withoutPowerSwaps([{ name: 'power module', alternative: 'A 9V battery works.' }, { name: 'drill', alternative: 'A screwdriver works.' }])).toEqual([
    { name: 'power module' },
    { name: 'drill', alternative: 'A screwdriver works.' },
  ])
  expect(safeAlternative('multimeter', 'A voltage tester works for this check.')).toBe('A voltage tester works for this check.')
  expect(safeAlternative('power module', null)).toBeNull()
  expect(safeAlternative('5V regulator', 'Wire the 9V battery straight in.')).toBeNull()
  expect(safeAlternative('18650 cell', 'A LiPo pack works.')).toBeNull()
  expect(safeAlternative('buck module', 'A 12V adapter works.')).toBeNull()
  expect(safeAlternative('LM7805', 'Use a 9V battery.')).toBeNull()
  const items = [{ name: 'power module', kind: 'part' as const, alternative: 'A 9V battery works.' }, { name: 'drill', kind: 'tool' as const, alternative: 'A 12V cordless driver works.' }]
  const findings = [
    { name: 'power module', seen: false, alternative: 'A 9V battery works.' },
    { name: 'drill', seen: false, alternative: '' },
  ]
  expect(missingItems(items, findings)).toEqual([
    { name: 'power module', alternative: null },
    { name: 'drill', alternative: 'A 12V cordless driver works.' },
  ])
})

test('a long list is cut short: three items in full, the rest named once (Nov 30)', () => {
  const missing = ['jack', 'lug wrench', 'socket set', 'breaker bar', 'torque wrench'].map((name) => ({ name, alternative: null }))
  expect(missingSpeech(missing)).toBe(
    "I can't see everything yet. No jack? I don't know a safe alternative here, so get one before you start. No lug wrench? I don't know a safe alternative here, so get one before you start. No socket set? I don't know a safe alternative here, so get one before you start. I also can't see the breaker bar and torque wrench: get them before you start. Say \"check again\" when you have it, \"ready\" to start, or \"skip\".",
  )
})

test('three missing items need no last sentence; a fourth with a substitute is named without a warning', () => {
  const three = ['a', 'b', 'c'].map((name) => ({ name, alternative: 'Use a spoon.' }))
  expect(missingSpeech(three)).not.toContain('I also')
  const four = [...three, { name: 'd', alternative: 'Use a fork.' }]
  expect(missingSpeech(four)).toContain("I also can't see the d.")
  expect(missingSpeech([...three, { name: 'e', alternative: null }])).toContain("I also can't see the e: get them before you start.")
  expect(missingSpeech(four)).not.toMatch(/[\u2013\u2014]/)
})

test('safety gear and anything holding a load is never swapped, whoever suggested it (Nov 30)', () => {
  // Seen on staging for the brake pads skill.
  expect(safeAlternative('Floor jack and jack stands', 'A sturdy wooden block works for this.')).toBeNull()
  for (const item of ['Torque wrench', 'Non contact voltage tester', 'Safety glasses', 'Nitrile gloves', 'Respirator', 'Wheel chocks', 'Ladder', 'Fire extinguisher']) {
    expect(safeAlternative(item, 'Something else works.'), item).toBeNull()
  }
  expect(safeAlternative('Wire brush', 'A stiff plastic brush works.')).toBe('A stiff plastic brush works.')
  for (const item of ['Axle stands', 'Stepladder', 'Car ramps', 'Eye protection', 'Protective eyewear', 'Hearing protection', 'Earplugs', 'Earmuffs', 'Hard hat', 'Steel toe boots', 'Lock-out tags', 'CO2 extinguisher']) {
    expect(safeAlternative(item, 'Something else works.'), item).toBeNull()
  }
  // Not safety gear: these keep a safe substitute.
  for (const item of ['DC barrel jack', 'Wiring harness', 'Continuity tester', 'Solder mask']) {
    expect(safeAlternative(item, 'A spare one from the kit works.'), item).toBe('A spare one from the kit works.')
  }
  expect(withoutPowerSwaps([{ name: 'Safety glasses', alternative: 'Sunglasses work.' }])).toEqual([{ name: 'Safety glasses' }])
})

test('names read naturally inside a sentence; acronyms keep their capitals', () => {
  expect(inSentence('Floor jack and jack stands')).toBe('floor jack and jack stands')
  expect(inSentence('USB cable')).toBe('USB cable')
  expect(inSentence('LED')).toBe('LED')
  expect(inSentence('breadboard')).toBe('breadboard')
  expect(inSentence('Arduino Uno')).toBe('Arduino Uno')
  expect(inSentence('C clamp or brake caliper piston tool')).toBe('C clamp or brake caliper piston tool')
  expect(inSentence('Floor jack')).toBe('floor jack')
  expect(inSentence('C-clamp')).toBe('C-clamp')
  expect(inSentence('A pair of tweezers')).toBe('a pair of tweezers')
  expect(missingSpeech([{ name: 'Wire brush', alternative: null }])).toContain('No wire brush?')
})
