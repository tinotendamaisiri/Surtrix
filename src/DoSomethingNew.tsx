// Do something new (Tino, Nov 29) at #do-something-new: the learner types or says what they
// want to do. A plainly or clearly dangerous task is turned away with a plain reason; anything
// else counts as one of the day's AI drafts (#113), is drafted by the Create a skill pipeline,
// saved to My skills, and opens in the Workspace, where Get ready runs and the coach guides it.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AccountPill } from './Account.tsx'
import { countDraft } from './draftCount.ts'
import { DRAFT_LIMIT_MESSAGE } from './draftLimit.ts'
import { dangerText, NEW_TASK_MAX_LENGTH, NOT_A_TASK_TEXT, plainDanger, taskProblem } from './doSomethingNew.ts'
import { draftAndSave, planNewTask } from './doSomethingNewCall.ts'
import { coachHash, SKILLS_HASH } from './screenAddress.ts'
import { onDeviceRecognition, PACK } from './useListening.ts'
import { VOICE_LANG } from './voice.ts'
import Wordmark from './Wordmark.tsx'
import './SkillsPage.css'
import './DoSomethingNew.css'

type Phase =
  | { kind: 'idle' }
  | { kind: 'working'; what: string }
  | { kind: 'stopped'; text: string; danger?: boolean }

export default function DoSomethingNew() {
  const [task, setTask] = useState('')
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [listening, setListening] = useState(false)
  const stopRef = useRef<(() => void) | null>(null)
  const onScreen = useRef(true)
  useEffect(() => {
    onScreen.current = true
    return () => {
      onScreen.current = false
      stopRef.current?.()
    }
  }, [])
  const canHear = onDeviceRecognition() !== null
  const startingRef = useRef(false)
  const noVoice = () => setPhase({ kind: 'stopped', text: 'Voice is not available in this browser. Type it instead.' })

  // One phrase, heard on this device; the words land in the box to check before Go.
  async function hear() {
    if (listening) return stopRef.current?.()
    if (startingRef.current) return
    const C = onDeviceRecognition()
    if (!C) return noVoice()
    startingRef.current = true
    try {
      if ((await C.available(PACK)) === 'unavailable' || !(await C.install(PACK))) return noVoice()
    } catch {
      return noVoice()
    } finally {
      startingRef.current = false
    }
    if (!onScreen.current) return
    const r = new C()
    r.lang = VOICE_LANG
    r.continuous = false
    r.interimResults = false
    r.processLocally = true
    r.onresult = (e) => {
      const words = Array.from(e.results).map((x) => x[0].transcript).join(' ').trim()
      if (words) setTask(words.slice(0, NEW_TASK_MAX_LENGTH))
    }
    r.onend = () => setListening(false)
    r.onerror = () => setListening(false)
    stopRef.current = () => r.stop()
    setListening(true)
    r.start()
  }

  async function go(event: FormEvent) {
    event.preventDefault()
    if (phase.kind === 'working') return
    const problem = taskProblem(task)
    if (problem) return setPhase({ kind: 'stopped', text: problem })
    const plain = plainDanger(task)
    if (plain) return setPhase({ kind: 'stopped', text: dangerText(plain), danger: true })
    setPhase({ kind: 'working', what: 'Checking it is safe to guide' })
    try {
      if (!(await countDraft())) return onScreen.current && setPhase({ kind: 'stopped', text: DRAFT_LIMIT_MESSAGE })
      const plan = await planNewTask(task)
      if (!onScreen.current) return
      if (plan.dangerous) return setPhase({ kind: 'stopped', text: dangerText(plan.reason), danger: true })
      if (!plan.notes) return setPhase({ kind: 'stopped', text: NOT_A_TASK_TEXT })
      setPhase({ kind: 'working', what: 'Drafting your steps' })
      const id = await draftAndSave(plan, task)
      if (!onScreen.current) return
      if (!id) return setPhase({ kind: 'stopped', text: NOT_A_TASK_TEXT })
      window.location.hash = coachHash(id)
    } catch (e) {
      console.error('Do something new failed', e)
      if (onScreen.current) setPhase({ kind: 'stopped', text: 'Could not draft the steps right now. Please try again.' })
    }
  }

  const working = phase.kind === 'working'
  return (
    <main className="skills-page">
      <header className="skills-header">
        <a href="#" className="skills-home" aria-label="Surtrix Tech home">
          <Wordmark white />
        </a>
        <nav className="skills-nav" aria-label="Pages">
          <a href={SKILLS_HASH} className="skills-navpill">
            Skills
          </a>
        </nav>
        <div className="skills-header-actions">
          <AccountPill pillClassName="skills-btn" />
        </div>
      </header>
      <div className="skills-wrap dsn-wrap">
        <p className="dsn-label">DO SOMETHING NEW</p>
        <h1>What do you want to do?</h1>
        <p className="dsn-sub">
          Type or say it. Gemini drafts the steps, checks your bench, and the coach guides you, asking a real expert when it is
          not sure. It is saved to My skills.
        </p>
        <form className="dsn-form" onSubmit={go}>
          <label htmlFor="dsn-task" className="skills-visually-hidden">
            What you want to do
          </label>
          <input
            id="dsn-task"
            type="text"
            placeholder="For example: fold a paper airplane"
            maxLength={NEW_TASK_MAX_LENGTH}
            value={task}
            onChange={(e) => {
              setTask(e.target.value)
              if (phase.kind === 'stopped') setPhase({ kind: 'idle' })
            }}
            disabled={working}
            autoComplete="off"
          />
          {canHear && (
            <button type="button" className="skills-btn" onClick={hear} disabled={working} aria-pressed={listening}>
              {listening ? 'Listening…' : 'Say it'}
            </button>
          )}
          <button type="submit" className="skills-btn skills-btn-gold" disabled={working || task.trim() === ''}>
            {working ? 'Working' : 'Draft my steps'}
          </button>
        </form>
        <div className="dsn-status" aria-live="polite">
          {phase.kind === 'working' && <p className="dsn-working">{phase.what}…</p>}
          {phase.kind === 'stopped' && (
            <div className={phase.danger ? 'dsn-note dsn-danger' : 'dsn-note'}>
              {phase.danger && <p className="dsn-note-label">NOT SAFE TO GUIDE</p>}
              <p>{phase.text}</p>
              {phase.danger && (
                <a className="skills-btn" href={SKILLS_HASH}>
                  Browse skills
                </a>
              )}
            </div>
          )}
        </div>
        <p className="dsn-small">Up to 5 drafts a day. Steps drafted by AI are not checked by an expert: ask one before any risky step.</p>
      </div>
    </main>
  )
}
