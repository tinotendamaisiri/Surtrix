import { DEMO_SKILL_ID } from './demoSkill.ts'
import type { Step } from './skill.ts'
import type { WatchKind } from './watch.ts'
import type { WiringVerdict } from './wiring.ts'

// What the coach is given (see Contracts in the build plan): a skill with its id, and
// each step with its id. The coach never makes up ids. tools is missing on a step saved
// before tools existed, and an empty list on a step that needs none.
export type CoachStep = Omit<Step, 'tools'> & { id: string; tools?: string[] }

// published is true for a skill an expert published (#52): its Exit goes to All skills.
// mine: this user created the skill (only then are the coach's lines saved with it, #100).
// badges: every safety badge of the skill and its steps (#104).
// toolDetails: the skill's own tools from Create a skill (#106), with what to use instead
// and a photo when there is one.
export type CoachSkill = {
  id: string
  title: string
  published?: boolean
  mine?: boolean
  badges?: string[]
  toolDetails?: { name: string; alternative?: string; photoUrl?: string }[]
  // From Create a skill (#106), when the skill has one.
  trade?: string
  steps: CoachStep[]
}

// The camera to open: a chosen one (Switch camera), or else the back camera where there is one
// (Nov 30: phones opened the front camera, showing the learner's face instead of the bench). A
// laptop with no back camera ignores the wish and opens its usual one.
export function cameraConstraints(deviceId?: string): { video: object; audio: false } {
  return { video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }, audio: false }
}

// Electronics words (wiring, the LED) only where they fit (Nov 30): the LED demo and skills in
// an electronics, electrical or soldering trade. The LED is watched only when a step has one.
// Parts and tools that make a skill electronics whatever its trade says (or when it has none).
const ELECTRONICS_ITEMS = /\b(?:LEDs?|resistors?|breadboard|capacitors?|transistors?|diodes?|soldering\s+iron|solder|multimeter|jumper\s+wires?|arduino|esp32|raspberry\s+pi|circuit\s+board|pcb)\b/i

export function watchKind(skill: Pick<CoachSkill, 'id' | 'trade' | 'steps'>): WatchKind {
  const electronics =
    skill.id === DEMO_SKILL_ID ||
    /electronic|electrical|electrician|solder|arduino/i.test(skill.trade ?? '') ||
    skill.steps.some((s) => [...s.parts, ...(s.tools ?? [])].some((item) => ELECTRONICS_ITEMS.test(item)))
  const led = electronics && skill.steps.some((s) => s.parts.some((p) => /\bLEDs?\b/i.test(p)))
  return { electronics, led }
}

// Where the learner is in a skill. Kept in memory only: a reload starts again.
export type CoachProgress = {
  // 0 based position of the step on screen.
  stepIndex: number
  // One entry per step, true once the learner marked it done.
  done: boolean[]
  // True after the last step was marked done.
  finished: boolean
}

export function startProgress(stepCount: number): CoachProgress {
  return { stepIndex: 0, done: Array<boolean>(stepCount).fill(false), finished: false }
}

export function goBack(progress: CoachProgress): CoachProgress {
  if (progress.stepIndex === 0) return progress
  return { ...progress, stepIndex: progress.stepIndex - 1 }
}

export function goNext(progress: CoachProgress): CoachProgress {
  if (progress.stepIndex >= progress.done.length - 1) return progress
  return { ...progress, stepIndex: progress.stepIndex + 1 }
}

// Goes straight to a step, from the Workspace's step list (#62). Nothing is marked done.
export function goToStep(progress: CoachProgress, index: number): CoachProgress {
  if (index < 0 || index >= progress.done.length) return progress
  return { ...progress, stepIndex: index, finished: false }
}

// Marks the current step done and moves to the next one; after the last step, the
// skill is finished.
export function markStepDone(progress: CoachProgress): CoachProgress {
  const done = progress.done.map((isDone, index) => isDone || index === progress.stepIndex)
  const isLast = progress.stepIndex >= progress.done.length - 1
  return isLast ? { ...progress, done, finished: true } : { stepIndex: progress.stepIndex + 1, done, finished: false }
}

// The Done mark follows the latest wiring check on a step (#39): a correct verdict marks the
// step done like Mark step done, "not yet" or "unsure" clears its mark, and a check that
// failed without a verdict (null) leaves the mark as it is. index is the step that was
// checked: the verdict arrives later, so it is not read from the step on screen.
export function followWiringCheck(progress: CoachProgress, index: number, verdict: WiringVerdict | null): CoachProgress {
  if (verdict === null) return progress
  if (verdict === 'correct' && index === progress.stepIndex) return markStepDone(progress)
  const done = progress.done.map((isDone, i) => (i === index ? verdict === 'correct' : isDone))
  return { ...progress, done }
}
