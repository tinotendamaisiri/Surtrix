import { useCallback, useEffect, useRef, useState } from 'react'
import { InferenceSource } from 'firebase/ai'
import AskExpert, { type AskRequest, type JudgeOffer } from './AskExpert.tsx'
import { useBenchWatch, type BenchLook, type BenchWatch } from './benchWatch.ts'
import { frameBrightness, grabFrameBase64 } from './cameraFrame.ts'
import Chat from './Chat.tsx'
import {
  appendItem,
  chatEntries,
  ChatDeviceTimeoutError,
  ChatGarbledError,
  ChatLimitedError,
  CHAT_MAX_LENGTH,
  chatLimitReached,
  garbledReplyIsFree,
  chatSentThisSession,
  countChatMessage,
  chatHistory,
  chatPreview,
  dropPassingAuto,
  entryStep,
  newChatId,
  putAuto,
  replaceItem,
  readChatSeenAt,
  seenNow,
  TO_EXPERT_FAILED,
  TO_EXPERT_NEEDS_PHOTO,
  TO_EXPERT_NO_PICTURE,
  TO_EXPERT_OFFLINE,
  TO_EXPERT_PHOTO_TOO_LARGE,
  TO_EXPERT_SENT,
  uncountChatMessage,
  unreadCount,
  wantsExpert,
  writeChatSeenAt,
  type ChatAnswer,
  type ChatEntry,
  type ChatItem,
  type SeenMark,
} from './chat.ts'
import { replyToChat } from './chatReply.ts'
import { CoachVoiceToggle, ListeningToggle } from './Listening.tsx'
import { useCoachVoice } from './useCoachVoice.ts'
import {
  ALL_DONE_SPEECH,
  chatQuestionIds,
  entrySpeech,
  newExpertReply,
  speechKey,
  stepSpeech,
  stepCheckWords,
  wiringLine,
} from './coachVoice.ts'
import { checkTopic, prepareTopicCheck, topicCheckPossible } from './topicCheck.ts'
import { useListening } from './useListening.ts'
import { listeningOn, listeningWithCamera, spokenAction, VOICE_NOTE_MS, voiceNoteText, type VoiceNote } from './voice.ts'
import { pickSavedAnswer, useSavedAnswers, type Pick as SavedPick } from './savedAnswers.ts'
import {
  goBack,
  goNext,
  followWiringCheck,
  goToStep,
  markStepDone,
  startProgress,
  type CoachProgress,
  type CoachSkill,
  type CoachStep,
  cameraConstraints,
  watchKind,
} from './coach.ts'
import {
  cantSeeAfterReading,
  cantSeeRoundEnds,
  cantSeeText,
  describeBenchAnswer,
  NO_CANT_SEE,
  partNotSeen,
  type CantSee,
} from './watch.ts'
import { describeWiringCheck, WIRING_DEADLINE_MS, WIRING_GIVE_UP_MS } from './wiring.ts'
import { checkWiring, type WiringResult } from './wiringCheck.ts'
import BackToSkills from './BackToSkills.tsx'
import { skillsTabFor } from './landingIntent.ts'
import { expertCards, skillParts, skillTools } from './workspace.ts'
import { askExpert, FrameTooLargeError, QUESTION_MAX_LENGTH, watchMyQuestions, type Question } from './questions.ts'
import { checkSavedAnswers } from './savedAnswerPick.ts'
import {
  afterNoFit,
  autoAskedThisSession,
  countAutoAsk,
  manualSendBlocked,
  MANUAL_SEND_BLOCKED,
  readAutoAskChoice,
  TOO_DARK_CHAT_TEXT,
  TOO_DARK_TEXT,
  tooDarkForExpert,
  uncountAutoAsk,
  writeAutoAskChoice,
  type AutoAsk,
  type AutoAskChoice,
} from './autoAsk.ts'
import { ExpertsCard, PartsList, SafetyList, StepList, ToolsList, WorkspaceShell, WorkspaceTopBar } from './WorkspacePanels.tsx'
import SafetyBadges from './SafetyBadges.tsx'
import { DRAFTED_SKILL_IDS } from './skillCatalog.ts'
import { AI_DRAFTED_LINE } from './skillsPage.ts'
import {
  missingSpeech,
  READY_ASK,
  READY_CHECK_LIMIT,
  READY_CHECKING,
  READY_FAILED,
  READY_LIMIT,
  READY_LOOK_MS,
  READY_MAX_MS,
  READY_NO_PICTURE,
  readyCommand,
  readyItems,
  startSpeech,
  type ReadyCommand,
} from './getReady.ts'
import { checkBench } from './getReadyCheck.ts'

// Where a wiring check result shows: under a step (by id), or on the All steps done screen.
const FINISHED = 'finished'

type Wiring =
  // slow: past the deadline, so the learner may carry on while the check runs.
  | { kind: 'checking'; stepId: string; slow: boolean }
  // showOn is the next step (or FINISHED) for a correct verdict, else the checked step.
  | { kind: 'result'; stepId: string; showOn: string; stepNumber: number; result: WiringResult }
  | { kind: 'failed'; stepId: string }

// The Surtrix Workspace (#62) for one skill: the parts and steps on the left, the camera
// in the middle, the step, the last wiring check and the expert answers on the right.
// The learner moves through the steps by hand; while the camera is on, Gemini Nano
// watches the bench on device. Mark step done has the cloud model check the wiring first.
export default function Coach({ skill }: { skill: CoachSkill | undefined }) {
  if (!skill) {
    return (
      <WorkspaceShell top={<WorkspaceTopBar exitTab="all" />}>
        <section className="ws-message ws-panel">
          <p>This skill could not be found.</p>
          <BackToSkills tab="all" className="ws-pill" />
        </section>
      </WorkspaceShell>
    )
  }
  return <CoachScreen skill={skill} />
}

// Yes readings in a row before the step moves on by itself (Tino, Nov 30).
const AUTO_ADVANCE_READINGS = 2

function CoachScreen({ skill }: { skill: CoachSkill }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  // False once the learner leaves, so a camera that opens late is turned off at once.
  const onScreenRef = useRef(true)
  // True from the Start camera click until the camera opens or fails, so a second
  // click never opens a second camera that would stay on.
  const startingRef = useRef(false)
  const [cameraStarting, setCameraStarting] = useState(false)
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraError, setCameraError] = useState(false)
  // How many cameras the device has: Switch camera shows only with more than one.
  const [cameraCount, setCameraCount] = useState(0)
  const [progress, setProgress] = useState(() => startProgress(skill.steps.length))
  const [wiring, setWiring] = useState<Wiring | null>(null)
  const step = skill.steps[progress.stepIndex]
  const checking = wiring?.kind === 'checking'
  const finishedRef = useRef(progress.finished)
  // Held only until the deadline: then Back, Next and Mark done anyway work again.
  const holding = checking && !wiring.slow
  // The running wiring check: its number, its cancel switch and its two timers (#9).
  const attemptRef = useRef(0)
  const runningRef = useRef<{ controller: AbortController; timers: ReturnType<typeof setTimeout>[] } | null>(null)
  // Electronics words and the LED only where they fit (Nov 30).
  const kind = watchKind(skill)
  const words = stepCheckWords(kind.electronics)
  // Auto advance (Nov 30): Nano also answers yes or no to the step's "Done when".
  const watch = useBenchWatch(videoRef, cameraOn && !progress.finished, step.id, step.parts, { ...kind, doneWhen: step.doneWhen })
  // Readings in a row where Nano said the step's "Done when" is true, for this step.
  const doneReadingsRef = useRef<{ stepId: string; count: number }>({ stepId: '', count: 0 })
  const autoAdvancedRef = useRef(false)
  // Talking to the Workspace (#80): each spoken message, recognised on the device. Turning
  // listening on starts loading Nano for the voice check (settled o).
  const listening = useListening(
    (text) => onSpoken(text),
    () => {
      prepareTopicCheck()
      void topicCheckPossible().then((possible) => setNoVoiceCheck(!possible))
    },
  )
  // The coach voice (#95, Achird since #100): it waits while the learner's heard words
  // wait, and Listening holds while it speaks, so the recogniser never hears the coach.
  const voice = useCoachVoice({ learnerTalking: listening.waiting || listening.hearing, skillId: skill.id, mine: skill.mine === true })
  useEffect(() => {
    listening.hold(voice.speaking)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.speaking])
  // Spoken messages Nano passed, waiting for the reply before them; sent one by one.
  // stops: listening's stop count when it was heard; an older one means listening stopped
  // since, and it never goes.
  const spokenQueue = useRef<{ text: string; stepId: string; stops: number }[]>([])
  // Spoken messages are checked one at a time, in the order they were said.
  const voiceCheckRef = useRef<Promise<void>>(Promise.resolve())
  // How many spoken messages Nano is checking now: "heard you" shows meanwhile.
  const [voiceChecking, setVoiceChecking] = useState(0)
  // The quiet note after a spoken message that did not go, until it fades.
  const [voiceNote, setVoiceNote] = useState<{ note: VoiceNote; id: number } | null>(null)
  // This device cannot run the voice check: spoken questions need typing here.
  const [noVoiceCheck, setNoVoiceCheck] = useState(false)
  // The step on screen now, for a check that finishes after the learner moved on.
  const stepIdRef = useRef('')
  // Set when a spoken "done" acts, until the step or the wiring check changes, so two
  // quick "done"s act once.
  const doneActingRef = useRef(false)
  // Every step's saved expert answers (#31), kept up to date while the coach is open (#65)
  // and loaded again after a failure (#43). They stay in memory, so they still help offline.
  const saved = useSavedAnswers(skill)

  // The chat (#74). On stacked layouts it is below the step, so an unsure verdict that
  // opens it scrolls it into view.
  const chatRef = useRef<HTMLElement>(null)
  const [chatOpen, setChatOpen] = useState(false)
  // What the chat holds for this page load, in memory only.
  const [chatItems, setChatItems] = useState<ChatItem[]>([])
  const chatItemsRef = useRef(chatItems)
  // When the learner last had the chat open: later replies and notifications count as new.
  const [chatSeenAt, setChatSeenAt] = useState<SeenMark>(
    () => readChatSeenAt(skill.id) ?? { local: Date.now(), server: null },
  )
  // What the chat shows and when it was last seen, for marking it seen when it leaves view.
  const entriesRef = useRef<ChatEntry[]>([])
  const chatSeenRef = useRef(chatSeenAt)
  const [answering, setAnswering] = useState(false)
  // Set at once when a reply starts, so phrases heard close together queue (#80).
  const answeringRef = useRef(false)
  // Typed messages sent this session (a page load), for the limit.
  const [chatSent, setChatSent] = useState(chatSentThisSession)
  // Opens the Ask an Expert panel from the chat.
  const [askRequest, setAskRequest] = useState<AskRequest | null>(null)

  // The AI asking an expert by itself when the wiring check is unsure (#65): the chat item
  // of the current run, which changes in place as the run goes on.
  const [currentAutoId, setCurrentAutoId] = useState<string | null>(null)
  const currentAutoIdRef = useRef<string | null>(null)
  // Opens the manual Ask an Expert panel with the check's words and photo: when automatic
  // asking is off, past the limit, or when asking failed.
  const [manualOffer, setManualOffer] = useState<JudgeOffer | null>(null)
  const [autoChoice, setAutoChoice] = useState<AutoAskChoice>(readAutoAskChoice)
  const [unsureCount, setUnsureCount] = useState(0)
  // Whether the manual Ask an Expert panel is open with a question not yet sent (#69).
  const panelOpenRef = useRef(false)
  const onPanelChange = useCallback((open: boolean) => {
    panelOpenRef.current = open
    // Cancelled: the "asking below" line no longer holds.
    if (!open) setChatItems((items) => items.filter((i) => !(i.kind === 'auto' && i.auto.kind === 'panel-open')))
  }, [])
  // This learner's questions on the skill, every step, live (#74): the chat shows them all,
  // and an open one on a step blocks a new automatic one there.
  const [mine, setMine] = useState<{ questions: Question[]; failed?: boolean }>({ questions: [] })
  const mineRef = useRef(mine)
  const savedRef = useRef(saved)
  const choiceRef = useRef(autoChoice)
  // Each automatic run's number: a step change or a new run makes an older one stop.
  const runRef = useRef(0)
  useEffect(() => {
    mineRef.current = mine
    savedRef.current = saved
    choiceRef.current = autoChoice
    chatItemsRef.current = chatItems
    chatSeenRef.current = chatSeenAt
  })
  useEffect(() => {
    return watchMyQuestions(
      skill.id,
      (questions) => setMine({ questions }),
      (e) => {
        console.error('Watching your questions failed', e)
        // The last list stays, so its rules and the chat keep working.
        setMine((m) => ({ questions: m.questions, failed: true }))
      },
    )
  }, [skill.id])

  // Counts the cameras now and whenever one is plugged in or out.
  useEffect(() => {
    const devices = navigator.mediaDevices
    if (!devices?.enumerateDevices) return
    let current = true
    const count = () =>
      devices
        .enumerateDevices()
        .then((all) => current && setCameraCount(all.filter((d) => d.kind === 'videoinput').length))
        .catch(() => {})
    count()
    devices.addEventListener?.('devicechange', count)
    return () => {
      current = false
      devices.removeEventListener?.('devicechange', count)
    }
  }, [])

  // The camera turns off when the learner leaves the coach.
  useEffect(() => {
    onScreenRef.current = true
    return () => {
      onScreenRef.current = false
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      // A wiring check still running is cancelled with the coach.
      runningRef.current?.timers.forEach(clearTimeout)
      runningRef.current?.controller.abort()
      runningRef.current = null
    }
  }, [])

  // Opens a camera (a given one, or the browser's choice) in place of the current one. True
  // once it is live.
  async function openCamera(deviceId?: string): Promise<boolean> {
    if (startingRef.current) return false
    // Chrome only starts the on device model download right after a click.
    watch.prepare()
    startingRef.current = true
    setCameraStarting(true)
    setCameraError(false)
    try {
      const stream = await navigator.mediaDevices.getUserMedia(cameraConstraints(deviceId))
      if (!onScreenRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return false
      }
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = stream
      videoRef.current!.srcObject = stream
      setCameraOn(true)
      // Labels and the full list are known only once a camera is allowed.
      navigator.mediaDevices
        .enumerateDevices()
        .then((all) => onScreenRef.current && setCameraCount(all.filter((d) => d.kind === 'videoinput').length))
        .catch(() => {})
      // If the camera stops on its own (for example the phone disconnects), Start camera
      // comes back.
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (streamRef.current !== stream) return
          stopCamera()
        })
      }
      return true
    } catch {
      setCameraError(true)
      return false
    } finally {
      startingRef.current = false
      setCameraStarting(false)
    }
  }

  // Start camera turns Listening on too (#92). The language pack and Nano get ready in this
  // tap, as they need it, and the camera never waits for them; the recogniser starts once the
  // camera is live, so its microphone prompt comes after the camera's.
  function startCamera() {
    if (streamRef.current || startingRef.current) return
    const cameraLive = openCamera()
    if (listeningWithCamera('start camera', listening.state) === 'turn on') listening.turnOn(cameraLive)
    if (progress.finished) return
    // The first camera of a visit on step 1 starts with Get ready; otherwise the tap that
    // starts hands free work reads the step (#95).
    if (!readyStartedRef.current && progress.stepIndex === 0) startGetReady(cameraLive)
    else voice.say({ id: `start-${Date.now()}`, stepId: step.id, text: currentStepSpeech(), fixed: true })
  }

  // Get ready (getReady.ts): once a visit, on the first camera. off: not running.
  type ReadyPhase = 'off' | 'waiting' | 'checking' | 'answered'
  const [readyPhase, setReadyPhase] = useState<ReadyPhase>('off')
  const readyPhaseRef = useRef<ReadyPhase>('off')
  const readyStartedRef = useRef(false)
  const readyTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const readyEndTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // The limit line is said once; another "check again" after it does nothing.
  const readyLimitSaidRef = useRef(false)
  const readyChecksRef = useRef(0)
  // For the screen: Check again goes once the limit line has been said.
  const [readyLimitShown, setReadyLimitShown] = useState(false)
  // Each check's number: ending Get ready or a newer check drops an older answer.
  const readyRunRef = useRef(0)
  // The coach's latest line, which carries Check again, Ready and Skip.
  const [readyId, setReadyId] = useState<string | null>(null)
  useEffect(
    () => () => {
      clearTimeout(readyTimerRef.current)
      clearTimeout(readyEndTimerRef.current)
    },
    [],
  )
  // On stacked layouts each new Get ready line brings the bar under the camera into view.
  const readyBarRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!readyId || !window.matchMedia('(max-width: 1100px)').matches) return
    // Typing in the chat (for example "skip"): the learner stays where they are.
    if (document.activeElement?.matches('.ws-chat input, .ws-chat textarea')) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    readyBarRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' })
  }, [readyId])

  function setReady(phase: ReadyPhase) {
    readyPhaseRef.current = phase
    setReadyPhase(phase)
  }

  function readyActive(): boolean {
    return readyPhaseRef.current !== 'off'
  }

  // A line of Get ready: shown in the chat and said now, so the lines are said in order.
  // prompt: it carries the choices. A "checking" line is shown only.
  function readyLine(text: string, extra: { source?: string; checking?: boolean } = {}, prompt = true): string {
    const id = newChatId()
    const stepId = step.id
    setChatItems((items) => appendItem(items, { id, at: Date.now(), kind: 'get-ready', stepId, text, ...extra }))
    if (!extra.checking) {
      spokenRef.current?.add(`get-ready:${id}`)
      voice.say({ id: `get-ready:${id}`, stepId, text })
    }
    if (prompt) setReadyId(id)
    return id
  }

  function startGetReady(cameraLive: Promise<boolean>) {
    readyStartedRef.current = true
    setChatOpen(true)
    // A skill with no tools or parts listed has nothing to look for.
    if (readyItems(skill).length === 0) return finishReady()
    setReady('waiting')
    readyLine(READY_ASK)
    readyEndTimerRef.current = setTimeout(() => readyActive() && endReady(), READY_MAX_MS)
    const run = readyRunRef.current
    void cameraLive.then((live) => {
      if (!onScreenRef.current || readyRunRef.current !== run || !readyActive()) return
      if (!live) return finishReady()
      readyTimerRef.current = setTimeout(() => void runReadyCheck(), READY_LOOK_MS)
    })
  }

  // One frame, one cloud call. Never blocks: a failure says so and waits for the learner.
  async function runReadyCheck() {
    clearTimeout(readyTimerRef.current)
    if (!readyActive() || readyPhaseRef.current === 'checking') return
    if (readyChecksRef.current >= READY_CHECK_LIMIT) {
      readyLimitSaidRef.current = true
      setReadyLimitShown(true)
      setReady('answered')
      readyLine(READY_LIMIT)
      return
    }
    const frame = cameraOnRef.current ? grabFrameBase64(videoRef.current) : null
    if (!frame) {
      setReady('answered')
      readyLine(READY_NO_PICTURE)
      return
    }
    readyChecksRef.current += 1
    const run = ++readyRunRef.current
    setReady('checking')
    // The choices stay on the line before, so Ready and Skip work while it checks.
    const checkingId = readyLine(READY_CHECKING, { checking: true }, false)
    let text = READY_FAILED
    let source: string | undefined
    let allSeen = false
    try {
      const result = await checkBench(skill, readyItems(skill), frame)
      text = missingSpeech(result.missing)
      source = result.source
      allSeen = result.missing.length === 0
    } catch (e) {
      console.error('The bench check failed', e)
    }
    if (!onScreenRef.current || readyRunRef.current !== run || !readyActive()) return
    setChatItems((items) => items.filter((i) => i.id !== checkingId))
    setReady('answered')
    readyLine(text, source ? { source } : {}, !allSeen)
    if (allSeen) finishReady()
  }

  // Ready, Skip, or everything seen: the line about what to wear, then the step.
  function finishReady() {
    endReady()
    readyLine(startSpeech(skill.badges), {}, false)
    if (!finishedRef.current) voice.say({ id: `start-${Date.now()}`, stepId: step.id, text: currentStepSpeech(), fixed: true })
  }

  // Ends Get ready with nothing said: the learner moved on by themselves.
  function endReady() {
    clearTimeout(readyTimerRef.current)
    clearTimeout(readyEndTimerRef.current)
    readyRunRef.current++
    setReady('off')
    setReadyId(null)
    setChatItems((items) => items.filter((i) => !(i.kind === 'get-ready' && i.checking)))
  }

  function onReadyCommand(command: ReadyCommand) {
    if (!readyActive()) return
    if (command === 'check again') {
      // Nothing to do while a check runs, or once the limit line has been said.
      if (readyPhaseRef.current === 'checking' || readyLimitSaidRef.current) return
      voice.stopCurrent()
      void runReadyCheck()
      return
    }
    voice.stopCurrent()
    finishReady()
  }

  function currentStepSpeech(): string {
    return stepSpeech(progress.stepIndex + 1, skill.steps.length, step.title, step.instruction, step.badges)
  }

  // Closes the camera; Listening is left as it is.
  function closeCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraOn(false)
  }

  function stopCamera() {
    if (readyActive()) endReady()
    closeCamera()
    if (listeningWithCamera('stop camera', listening.state) === 'turn off') listening.turnOff()
  }

  // The next camera in the device's list after the one in use.
  async function switchCamera() {
    const inUse = streamRef.current?.getVideoTracks()[0]?.getSettings().deviceId
    const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput')
    if (cameras.length < 2) return
    const at = cameras.findIndex((c) => c.deviceId === inUse)
    // Some phones cannot open two cameras at once, so the one in use closes first. If the next
    // one does not open, the camera is off, so Listening goes off as with Stop camera.
    closeCamera()
    if (!(await openCamera(cameras[(at + 1) % cameras.length].deviceId))) stopCamera()
  }

  // Ends the running wiring check, if any: a later answer belongs to a step the learner left,
  // so the call is cancelled and its answer, if it still comes, is dropped.
  function endWiringCheck() {
    attemptRef.current++
    const running = runningRef.current
    runningRef.current = null
    running?.timers.forEach(clearTimeout)
    running?.controller.abort()
  }

  // Every step change ends the last wiring check: its result belongs to that step.
  function move(change: (p: CoachProgress) => CoachProgress) {
    if (readyActive()) endReady()
    endWiringCheck()
    setWiring(null)
    runRef.current++
    endAutoAsk()
    setManualOffer(null)
    setAskRequest(null)
    // A spoken message still waiting was about the step being left.
    dropSpokenQueue()
    setProgress(change)
  }

  // Shows an automatic asking state in the chat: a new notification, or the run's own one
  // changed in place.
  function showAutoAsk(auto: AutoAsk) {
    currentAutoIdRef.current = auto.id
    setCurrentAutoId(auto.id)
    // Every state after the check of the saved answers is news for the learner.
    setChatItems((items) => putAuto(items, auto, Date.now(), auto.kind !== 'picking'))
  }

  // Changes a run's notification, even once it is no longer the current one. news: the
  // change is news for the learner, so it counts as new in the closed chat.
  function updateAutoAsk(id: string, change: (auto: AutoAsk) => AutoAsk, news = false) {
    const now = Date.now()
    setChatItems((items) =>
      items.map((i) => (i.id === id && i.kind === 'auto' ? { ...i, at: news ? now : i.at, auto: change(i.auto) } : i)),
    )
  }

  // The current run stops being current. A notice not answered, a check of the saved answers
  // and an "asking below" line only hold while current, so they are taken out.
  function endAutoAsk() {
    const id = currentAutoIdRef.current
    currentAutoIdRef.current = null
    setCurrentAutoId(null)
    setChatItems((items) => dropPassingAuto(items, id))
  }

  function openChat() {
    setChatOpen(true)
  }

  function closeChat() {
    const mark = seenNow(entriesRef.current, Date.now(), chatSeenRef.current)
    setChatOpen(false)
    setChatSeenAt(mark)
    writeChatSeenAt(skill.id, mark)
  }

  // Whenever the open chat stops being in view (the page closes, the learner leaves the
  // Workspace, or all steps are done), everything in it was seen up to then.
  const chatInView = chatOpen && !progress.finished
  useEffect(() => {
    if (!chatInView) return
    const seen = () => writeChatSeenAt(skill.id, seenNow(entriesRef.current, Date.now(), chatSeenRef.current))
    // Phones can close a hidden tab without pagehide, so going hidden counts too.
    const hidden = () => document.visibilityState === 'hidden' && seen()
    window.addEventListener('pagehide', seen)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('pagehide', seen)
      document.removeEventListener('visibilitychange', hidden)
      seen()
    }
  }, [chatInView, skill.id])

  // Ask an Expert from the chat: the panel opens with the current camera frame.
  function askAnExpert(question: string) {
    setAskRequest({ question, frame: cameraOn ? grabFrameBase64(videoRef.current) : null })
  }

  // A spoken message (#80): "done" finishes the step (settled g); anything else goes to the
  // chat like typing only once Nano on this device has passed it as talk about the task
  // (settled m to p). Its words show only then.
  function onSpoken(text: string) {
    if (progress.finished) return
    // "Check again", "ready" or "skip" while getting ready.
    const command = readyActive() ? readyCommand(text) : null
    if (command) {
      setChatItems((items) =>
        appendItem(items, { id: newChatId(), at: Date.now(), kind: 'typed', stepId: step.id, text, spoken: true, command: true }),
      )
      onReadyCommand(command)
      return
    }
    const action = spokenAction(text)
    // "Next", "back" and "repeat" (Nov 30): the same as Next, Back, and hearing the step again.
    if (action === 'next' || action === 'back' || action === 'repeat') {
      setChatItems((items) =>
        appendItem(items, { id: newChatId(), at: Date.now(), kind: 'typed', stepId: step.id, text, spoken: true, command: true }),
      )
      const last = progress.stepIndex === skill.steps.length - 1
      const first = progress.stepIndex === 0
      if (action === 'repeat') voice.say({ id: `repeat-${Date.now()}`, stepId: step.id, text: currentStepSpeech(), fixed: true })
      else if (holding) return
      else if (action === 'next' && !last) move(goNext)
      else if (action === 'back' && !first) move(goBack)
      return
    }
    if (action === 'done') {
      setChatItems((items) =>
        appendItem(items, { id: newChatId(), at: Date.now(), kind: 'typed', stepId: step.id, text, spoken: true, command: true }),
      )
      // Like Mark step done; ignored while a wiring check runs (settled h).
      if (!checking && !doneActingRef.current) {
        doneActingRef.current = true
        void markDone()
      }
      return
    }
    const stepId = step.id
    const stops = listening.stops()
    const context = {
      skillTitle: skill.title,
      step: { title: step.title, instruction: step.instruction, parts: step.parts },
      lastReply: chatHistory(chatItemsRef.current).findLast((turn) => turn.from === 'ai')?.text ?? null,
    }
    setVoiceChecking((n) => n + 1)
    voiceCheckRef.current = voiceCheckRef.current
      .then(async () => {
        // The count goes down last, so the render it causes sends what was queued, and it
        // always goes down, so "Heard you" never stays on.
        try {
          const verdict = await checkTopic(context, text)
          // Listening stopped since: the message goes nowhere, with no note (settled r).
          if (!onScreenRef.current || listening.stops() !== stops) return
          // A question about a step already left goes nowhere, with a note; other talk from
          // then needs no note on the new step (Tino, Nov 21).
          if (stepIdRef.current !== stepId || finishedRef.current) {
            if (verdict === 'about the task') showVoiceNote('left')
            return
          }
          if (verdict !== 'about the task') {
            showVoiceNote(verdict === 'other talk' ? 'dropped' : 'unchecked')
            return
          }
          spokenQueue.current.push({ text, stepId, stops })
        } finally {
          if (onScreenRef.current) setVoiceChecking((n) => n - 1)
        }
      })
      .catch((e) => console.error('The voice check failed', e))
  }

  // A spoken message heard and not yet sent or let go, shown only while listening is on.
  const heardYou = listeningOn(listening.state) && (listening.waiting || voiceChecking > 0)

  // Spoken words still waiting for their silence or for a reply are dropped when their step
  // is left, with a note (Tino, Nov 21).
  function dropSpokenQueue() {
    const heard = listening.drop()
    if (spokenQueue.current.length === 0 && !heard) return
    spokenQueue.current = []
    showVoiceNote('left')
  }

  const voiceNoteTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  function showVoiceNote(note: VoiceNote) {
    clearTimeout(voiceNoteTimer.current)
    setVoiceNote({ note, id: Date.now() })
    voiceNoteTimer.current = setTimeout(() => setVoiceNote(null), VOICE_NOTE_MS)
  }
  useEffect(() => () => clearTimeout(voiceNoteTimer.current), [])

  // What is on screen now, for a voice check that finishes later.
  const cameraOnRef = useRef(false)
  useEffect(() => {
    stepIdRef.current = step.id
    finishedRef.current = progress.finished
    cameraOnRef.current = cameraOn
  })

  // The can't see warning (#95): each new reading from Nano on the current step goes through
  // the rules once. The warning opens the chat; its confirmation only counts as new. No
  // model call of its own.
  const cantSeeRef = useRef<CantSee>(NO_CANT_SEE)
  const lookRef = useRef<BenchLook | null>(null)
  useEffect(() => {
    lookRef.current = watch.look
  })
  const lastLookRef = useRef<BenchLook | null>(null)
  // Every step change starts afresh, even back to a step before any new reading.
  useEffect(() => {
    cantSeeRef.current = NO_CANT_SEE
  }, [step.id])
  useEffect(() => {
    const look = watch.look
    if (!look) {
      cantSeeRef.current = cantSeeRoundEnds(cantSeeRef.current)
      // A break in watching (camera off, tab hidden) starts the count again.
      doneReadingsRef.current = { stepId: '', count: 0 }
      return
    }
    if (look === lastLookRef.current) return
    lastLookRef.current = look
    // While getting ready the learner is showing the bench, not doing step 1.
    if (readyPhaseRef.current !== 'off') return
    if (progress.finished || look.stepId !== step.id) return
    // Auto advance (Nov 30): two yes readings in a row move to the next step, no tap needed.
    // A step already done (the learner went back to it) never moves on by itself.
    const counted =
      doneReadingsRef.current.stepId === look.stepId && !progress.done[progress.stepIndex] ? doneReadingsRef.current.count : 0
    // While a step check runs, readings start the count again, so its result is never
    // overruled by readings taken before it.
    const count = look.answer.done === true && !progress.done[progress.stepIndex] && !checking ? counted + 1 : 0
    doneReadingsRef.current = { stepId: look.stepId, count }
    if (count >= AUTO_ADVANCE_READINGS) {
      doneReadingsRef.current = { stepId: '', count: 0 }
      autoAdvancedRef.current = true
      move(markStepDone)
      return
    }
    const { state, say } = cantSeeAfterReading(cantSeeRef.current, look.stepId, look.answer)
    cantSeeRef.current = state
    if (!say) return
    setChatItems((items) =>
      appendItem(items, { id: newChatId(), at: Date.now(), kind: 'bench', stepId: look.stepId, said: say.said, text: cantSeeText(say) }),
    )
    if (say.said === 'cant-see') setChatOpen(true)
    // Only a new reading acts; checking and move are read as they are then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watch.look, step.id, progress.finished])

  // A new step, or a wiring check starting or ending, lets the next "done" act.
  useEffect(() => {
    doneActingRef.current = false
  }, [progress.stepIndex, progress.finished, wiring])

  // The next spoken message goes once the reply before it is in, and the chat opens so the
  // reply is seen (settled p). Past the message limit it is shown, beside the limit line,
  // and not sent; the chat opens for that too (Tino, Nov 21).
  useEffect(() => {
    if (answering || answeringRef.current) return
    let next = spokenQueue.current.shift()
    let left = false
    // Listening stopped since: dropped with no note. A step left: dropped with a note.
    while (next && (next.stops !== listening.stops() || next.stepId !== step.id || progress.finished)) {
      if (next.stops === listening.stops()) left = true
      next = spokenQueue.current.shift()
    }
    if (left) showVoiceNote('left')
    if (!next) return
    setChatOpen(true)
    if (chatLimitReached(chatSent)) {
      const { text, stepId } = next
      setChatItems((items) =>
        appendItem(items, { id: newChatId(), at: Date.now(), kind: 'typed', stepId, text, spoken: true, command: true }),
      )
      return
    }
    void sendChat(next.text, true)
    // A message joins the queue just before voiceChecking goes down, so that change runs this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answering, voiceChecking, step.id, progress.finished, chatSent, listening.state])

  // A chat message asking for an expert (#139): sent through Ask an Expert with the current
  // photo, as the panel sends it, so the expert's answer comes back marked as theirs. With no
  // picture the panel opens with the message filled in, since an expert needs a photo. The
  // coach says it went only once the server has it.
  const sendingToExpertRef = useRef(false)
  async function sendToExpert(message: string, spoken: boolean) {
    if (sendingToExpertRef.current) return
    const s = step
    setChatItems((items) => appendItem(items, { id: newChatId(), at: Date.now(), kind: 'typed', stepId: s.id, text: message, spoken, toExpert: true }))
    const say = (text: string) =>
      setChatItems((items) => appendItem(items, { id: newChatId(), at: Date.now(), kind: 'to-expert', stepId: s.id, text }))
    if (manualSendBlocked(autoChoice, stepQuestions)) return say(`${MANUAL_SEND_BLOCKED} Their answer will show here.`)
    const question = message.slice(0, QUESTION_MAX_LENGTH)
    const frame = cameraOn ? grabFrameBase64(videoRef.current) : null
    if (!frame) {
      say(cameraOn ? TO_EXPERT_NO_PICTURE : TO_EXPERT_NEEDS_PHOTO)
      askAnExpert(question)
      return
    }
    sendingToExpertRef.current = true
    try {
      const { saved } = await askExpert({
        step: { skillId: skill.id, skillTitle: skill.title, stepId: s.id, stepNumber: progress.stepIndex + 1, stepTitle: s.title, stepInstruction: s.instruction },
        question,
        frameBase64: frame,
        judgeSaid: null,
      })
      // As the panel does: up to 8 s for the server; offline it goes once the network is back.
      const inTime = await Promise.race([saved.then(() => true), new Promise<false>((resolve) => setTimeout(() => resolve(false), 8000))])
      if (inTime) say(TO_EXPERT_SENT)
      else {
        say(TO_EXPERT_OFFLINE)
        saved.catch((e: unknown) => {
          console.error('Could not send the question to an expert', e)
          say(TO_EXPERT_FAILED)
        })
      }
    } catch (e) {
      console.error('Could not send the question to an expert', e)
      say(e instanceof FrameTooLargeError ? TO_EXPERT_PHOTO_TOO_LARGE : TO_EXPERT_FAILED)
    } finally {
      sendingToExpertRef.current = false
    }
  }

  // spoken: said while listening, so it is labelled YOU SAID.
  async function sendChat(text: string, spoken = false) {
    // Typed and spoken messages keep the same length limit.
    const message = text.trim().slice(0, CHAT_MAX_LENGTH)
    // The ref, not the rendered state, says whether a reply is being made: a phrase heard
    // just as a reply lands is never lost between them.
    if (message === '' || progress.finished) return
    // "Check again", "ready" or "skip" while getting ready: never a question for the AI.
    const command = readyActive() ? readyCommand(message) : null
    if (command) {
      setChatItems((items) =>
        appendItem(items, { id: newChatId(), at: Date.now(), kind: 'typed', stepId: step.id, text: message, spoken, command: true }),
      )
      onReadyCommand(command)
      return
    }
    if (answeringRef.current) return
    // A message asking for an expert or a person goes to one, never to the AI (#139). Past the
    // AI's message limit the chat box is closed, and Ask an Expert stays the way to one.
    if (wantsExpert(message)) return sendToExpert(message, spoken)
    if (chatLimitReached(chatSent)) return
    const s = step
    const stepNumber = progress.stepIndex + 1
    const history = chatHistory(chatItemsRef.current)
    const thinkingId = newChatId()
    const now = Date.now()
    setChatItems((items) =>
      appendItem(appendItem(items, { id: newChatId(), at: now, kind: 'typed', stepId: s.id, text: message, spoken }), {
        id: thinkingId,
        at: now,
        kind: 'thinking',
        stepId: s.id,
      }),
    )
    answeringRef.current = true
    setAnswering(true)
    setChatSent(countChatMessage())
    const look = watch.look?.stepId === s.id ? watch.look : null
    // While the camera is on, the coach sees the bench now with the message (Nov 30).
    const frame = cameraOn ? grabFrameBase64(videoRef.current) : null
    // Measured with the photo, so the photo an expert might get is the one judged dark or not.
    const frameDark = frame !== null && tooDarkForExpert(frameBrightness(videoRef.current))
    let item: ChatItem
    try {
      const reply = await replyToChat({
        skillTitle: skill.title,
        stepNumber,
        stepCount: skill.steps.length,
        step: s,
        savedAnswers: saved.kind === 'loaded' ? (saved.byStep[s.id] ?? []) : [],
        benchRead: look ? describeBenchAnswer(look.answer) : null,
        history,
        message,
      }, frame, cameraOn)
      // The latest reading on this step when the answer lands (#95), only where the reply did not
      // judge the photo itself (Nov 30): a cloud reply that saw the bench is not contradicted.
      const sawPhoto = frame !== null && reply.source === InferenceSource.IN_CLOUD
      const partWarning = sawPhoto ? undefined : (partNotSeen(reply.answer.aboutPart ?? null, lookRef.current, s.id) ?? undefined)
      item = { id: thinkingId, at: Date.now(), kind: 'reply', stepId: s.id, question: message, answer: reply.answer, source: reply.source, partWarning }
    } catch (e) {
      console.error('The chat could not answer', e)
      const garbled = e instanceof ChatGarbledError
      // A garbled or blocked cloud reply does not count toward the limit, up to a few.
      if (garbled && garbledReplyIsFree()) setChatSent(uncountChatMessage())
      item = {
        id: thinkingId,
        at: Date.now(),
        kind: 'reply-failed',
        stepId: s.id,
        question: message,
        reason:
          e instanceof ChatLimitedError ? 'limited' : garbled || e instanceof ChatDeviceTimeoutError ? 'unanswered' : 'error',
      }
    }
    answeringRef.current = false
    if (!onScreenRef.current) return
    setChatItems((items) => replaceItem(items, thinkingId, item))
    setAnswering(false)
    if (item.kind === 'reply') askAfterUnsureReply(s, stepNumber - 1, message, item.answer, frame, frameDark)
  }

  // With Ask experts for me on, an unsure chat reply that found no saved answer has the AI ask
  // a real expert by itself, with the learner's message and a photo of the bench, under the
  // same rules as an unsure wiring check (one open question a step, 3 a session).
  function askAfterUnsureReply(s: CoachStep, index: number, message: string, answer: ChatAnswer, sent: string | null, sentDark: boolean) {
    if (!answer.unsure || answer.savedAnswer || choiceRef.current !== 'on') return
    if (stepIdRef.current !== s.id || finishedRef.current || !cameraOnRef.current) return
    // A wiring check's run still choosing a saved answer is left to finish.
    const current = chatItemsRef.current.find((i) => i.id === currentAutoIdRef.current)
    if (current?.kind === 'auto' && current.auto.kind === 'picking') return
    // The photo the AI judged, else the camera now; never one too dark to show an expert anything.
    const frame = sent ?? grabFrameBase64(videoRef.current)
    if (!frame) return
    if (sent ? sentDark : tooDarkForExpert(frameBrightness(videoRef.current))) {
      setChatItems((items) => appendItem(items, { id: newChatId(), at: Date.now(), kind: 'to-expert', stepId: s.id, text: TOO_DARK_CHAT_TEXT }))
      return
    }
    endAutoAsk()
    void runAutoAsk(s, index, { said: answer.text, frame }, newChatId(), message, true)
  }

  function questionStep(s: CoachStep, index: number) {
    return {
      skillId: skill.id,
      skillTitle: skill.title,
      stepId: s.id,
      stepNumber: index + 1,
      stepTitle: s.title,
      stepInstruction: s.instruction,
    }
  }

  // An unsure verdict: ask the learner the first time, leave it to them when automatic
  // asking is off, else let the AI ask.
  function handleUnsure(s: CoachStep, index: number, offer: JudgeOffer) {
    setUnsureCount((n) => n + 1)
    // The chat opens by itself when the AI is unsure: that is when the learner is needed.
    openChat()
    // An open Ask an Expert panel takes this check's photo and words (#69).
    if (panelOpenRef.current) setManualOffer(offer)
    const choice = choiceRef.current ?? readAutoAskChoice()
    if (choice === null) {
      showAutoAsk({ id: newChatId(), stepId: s.id, kind: 'notice', said: offer.said, offer, index })
      return
    }
    if (choice === 'off') {
      setManualOffer(offer)
      return
    }
    void runAutoAsk(s, index, offer)
  }

  function chooseAutoAsk(choice: 'on' | 'off') {
    writeAutoAskChoice(choice)
    setAutoChoice(choice)
    choiceRef.current = choice
    // Answering the first time notice decides this verdict too.
    const current = chatItems.find((i) => i.id === currentAutoId)
    if (current?.kind !== 'auto' || current.auto.kind !== 'notice' || current.auto.stepId !== step.id) return
    const { offer, index, id } = current.auto
    if (choice === 'on') void runAutoAsk(step, index, offer, id)
    else {
      endAutoAsk()
      setManualOffer(offer)
    }
  }

  // The saved answers first; if none fits, a question with the photo, the step and the
  // AI's own words, unless one is already open on this step or the limit is reached.
  // id: the notification to change, the notice's when the learner just chose.
  // question: the learner's own message when an unsure chat reply asks (it already looked at
  // the saved answers), else the ready made wiring question.
  async function runAutoAsk(
    s: CoachStep,
    index: number,
    offer: JudgeOffer,
    id: string = newChatId(),
    question: string = words.autoQuestion,
    savedChecked = false,
  ) {
    const run = ++runRef.current
    const stillHere = () => onScreenRef.current && runRef.current === run
    const said = offer.said
    const frame = offer.frame
    if (!savedChecked) showAutoAsk({ id, stepId: s.id, kind: 'picking', said })
    const current = savedRef.current
    const answers = current.kind === 'loaded' && !savedChecked ? (current.byStep[s.id] ?? []) : []
    if (answers.length > 0) {
      const result = await checkSavedAnswers(() => pickSavedAnswer(s.title, said, answers))
      if (!stillHere()) return
      if (result.kind === 'picked' && result.pick.answer) {
        showAutoAsk({ id, stepId: s.id, kind: 'saved', said, pick: result.pick as SavedPick & { answer: NonNullable<SavedPick['answer']> } })
        return
      }
    }
    const open = mineRef.current.questions.find((q) => q.stepId === s.id && q.status === 'open')
    const next = afterNoFit({ panelOpen: panelOpenRef.current, openOnStep: open !== undefined, asked: autoAskedThisSession() })
    // The learner is already asking in the manual panel: their Send is the one question.
    if (next === 'panel-open') {
      showAutoAsk({ id, stepId: s.id, kind: 'panel-open', said })
      return
    }
    if (next === 'still-waiting') {
      // From the chat nothing has shown yet: one note a question is enough, not one a message.
      if (savedChecked) return
      showAutoAsk({ id, stepId: s.id, kind: 'still-waiting', said, questionId: open?.id ?? null })
      return
    }
    if (next === 'limit') {
      // From the chat, the reply's own Ask an expert button is the way on: no note each message.
      if (savedChecked) return
      showAutoAsk({ id, stepId: s.id, kind: 'limit', said })
      setManualOffer(offer)
      return
    }
    // The learner may have switched it off while the saved answers were checked.
    if ((choiceRef.current ?? readAutoAskChoice()) !== 'on') {
      endAutoAsk()
      setManualOffer(offer)
      return
    }
    countAutoAsk()
    const failed = (e: unknown) => {
      console.error('Could not ask an expert', e)
      uncountAutoAsk()
      if (!onScreenRef.current) return
      // The notification says so even after a step change, as news; the panel opens, in the
      // open chat, only on its step.
      updateAutoAsk(id, () => ({ id, stepId: s.id, kind: 'failed', said }), true)
      if (stillHere()) {
        openChat()
        setManualOffer(offer)
      }
    }
    showAutoAsk({ id, stepId: s.id, kind: navigator.onLine ? 'asking' : 'queued', said, questionId: null, frame })
    try {
      const { id: questionId, saved: sent } = await askExpert({
        step: questionStep(s, index),
        question: question.slice(0, QUESTION_MAX_LENGTH),
        frameBase64: offer.frame,
        judgeSaid: said,
      })
      // The notification keeps its question after a step change, so the chat links them.
      if (onScreenRef.current) updateAutoAsk(id, (a) => ('questionId' in a ? { ...a, questionId } : a))
      // Offline, the question waits in Firestore's queue and goes once back online.
      sent.then(() => {
        if (onScreenRef.current) updateAutoAsk(id, (a) => (a.kind === 'queued' ? { ...a, kind: 'asking' } : a))
      }, failed)
    } catch (e) {
      failed(e)
    }
  }

  // One cloud check per click. With the camera off the step is marked done unchecked.
  async function markDone() {
    if (checking) return
    if (readyActive()) endReady()
    if (!cameraOn) {
      move(markStepDone)
      return
    }
    const frame = grabFrameBase64(videoRef.current)
    const brightness = frameBrightness(videoRef.current)
    // The camera is on but has no picture yet: nothing to check, so say so.
    if (!frame) {
      setWiring({ kind: 'failed', stepId: step.id })
      return
    }
    const index = progress.stepIndex
    endWiringCheck()
    const attempt = attemptRef.current
    const controller = new AbortController()
    const stillCurrent = () => onScreenRef.current && attemptRef.current === attempt
    runningRef.current = {
      controller,
      timers: [
        setTimeout(() => stillCurrent() && setWiring({ kind: 'checking', stepId: step.id, slow: true }), WIRING_DEADLINE_MS),
        setTimeout(() => controller.abort(), WIRING_GIVE_UP_MS),
      ],
    }
    setWiring({ kind: 'checking', stepId: step.id, slow: false })
    // A new check stops an automatic run from the last verdict, which may still be picking:
    // its photo is out of date, and a correct verdict moves on without a step change.
    runRef.current++
    endAutoAsk()
    try {
      const result = await checkWiring(step, frame, controller.signal, kind.electronics)
      if (!stillCurrent()) return
      endWiringCheck()
      const checked = { stepId: step.id, stepNumber: index + 1, result }
      if (result.check.verdict === 'correct') {
        const next = index === skill.steps.length - 1 ? FINISHED : skill.steps[index + 1].id
        setWiring({ kind: 'result', ...checked, showOn: next })
        // A spoken message still waiting was about the step just finished.
        dropSpokenQueue()
        setProgress((p) => followWiringCheck(p, index, 'correct'))
      } else {
        setWiring({ kind: 'result', ...checked, showOn: step.id })
        // The Done mark never says a step is fine while its latest check says it is not.
        setProgress((p) => followWiringCheck(p, index, result.check.verdict))
        if (result.check.verdict === 'unsure') {
          // A picture too dark to show anything is not one to send an expert (Nov 30).
          if (tooDarkForExpert(brightness)) {
            setChatItems((items) => appendItem(items, { id: newChatId(), at: Date.now(), kind: 'to-expert', stepId: step.id, text: TOO_DARK_TEXT }))
            openChat()
            // As with an unsure check: on stacked layouts the chat scrolls into view.
            setUnsureCount((n) => n + 1)
          } else handleUnsure(step, index, { said: describeWiringCheck(result.check, kind.electronics), frame })
        }
      }
    } catch (e) {
      if (!stillCurrent()) return
      endWiringCheck()
      console.error('Wiring check failed', e)
      setWiring({ kind: 'failed', stepId: step.id })
      setProgress((p) => followWiringCheck(p, index, null))
    }
  }

  const here = progress.finished ? FINISHED : step.id
  const shownResult = wiring?.kind === 'result' && wiring.showOn === here ? wiring : null
  // An unsure verdict is shown in the chat. On stacked layouts the chat is below the step,
  // so it scrolls into view.
  useEffect(() => {
    if (unsureCount === 0 || !window.matchMedia('(max-width: 1100px)').matches) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    chatRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }, [unsureCount])
  const isFirst = progress.stepIndex === 0
  const isLast = progress.stepIndex === skill.steps.length - 1

  const exitTab = skillsTabFor(skill.id, skill.published)
  const parts = skillParts(skill.steps)
  const tools = skillTools(skill.steps)
  const experts =
    saved.kind === 'loaded' ? { kind: 'loaded' as const, cards: expertCards(skill.steps, saved.byStep, step.id) } : saved
  const stepQuestions = mine.questions.filter((q) => q.stepId === step.id)
  const entries = chatEntries(chatItems, mine.questions, skill.steps)
  useEffect(() => {
    entriesRef.current = entries
  })

  // The coach voice (#95) reads each new chat entry that has words to say, once. An
  // expert's reply is read only when its question was in the chat before it.
  const spokenRef = useRef<Set<string> | null>(null)
  const knownQuestionsRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    const knownBefore = knownQuestionsRef.current
    knownQuestionsRef.current = new Set([...knownBefore, ...chatQuestionIds(entries)])
    if (!spokenRef.current) {
      spokenRef.current = new Set(entries.map(speechKey))
      return
    }
    const spoken = spokenRef.current
    for (const entry of entries) {
      const key = speechKey(entry)
      if (spoken.has(key)) continue
      spoken.add(key)
      if (entry.kind === 'expert-reply' && !newExpertReply(entry.question.id, knownBefore)) continue
      const text = entrySpeech(entry)
      if (text) voice.say({ id: key, stepId: entry.kind === 'expert-reply' ? null : entryStep(entry), text, fixed: entry.kind === 'bench' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries])

  // The wiring verdict, or that the check could not run (#95). A correct verdict belongs
  // to the step it moves on to, so the step change does not drop it.
  useEffect(() => {
    if (wiring?.kind === 'result') {
      voice.say({ id: `wiring-${Date.now()}`, stepId: wiring.showOn, text: wiringLine(wiring.stepNumber, wiring.result.check, kind.electronics) })
    } else if (wiring?.kind === 'failed') {
      voice.say({ id: `wiring-${Date.now()}`, stepId: wiring.stepId, text: words.failed })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wiring])

  // The quiet note after a spoken message that did not go.
  useEffect(() => {
    if (voiceNote) voice.say({ id: `note-${voiceNote.id}`, stepId: null, text: voiceNoteText(voiceNote.note) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceNote])

  // This step's and the next step's saved lines load ahead, so their instructions and
  // warnings play at once (#100).
  const nextStepId = skill.steps[progress.stepIndex + 1]?.id
  useEffect(() => {
    voice.prepare(step.id)
    if (nextStepId) voice.prepare(nextStepId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.id, nextStepId])

  // A step change reads the new step; opening the Workspace reads nothing.
  const stepSpokenRef = useRef(here)
  useEffect(() => {
    if (stepSpokenRef.current === here) return
    stepSpokenRef.current = here
    // After an auto advance the coach says so first (Nov 30).
    const auto = autoAdvancedRef.current
    autoAdvancedRef.current = false
    if (progress.finished) voice.newStep({ id: `step-${Date.now()}`, stepId: FINISHED, text: auto ? `Step done. ${ALL_DONE_SPEECH}` : ALL_DONE_SPEECH })
    else if (auto) {
      voice.newStep({ id: `step-${Date.now()}`, stepId: step.id, text: 'Step done. Next:' })
      voice.say({ id: `step-said-${Date.now()}`, stepId: step.id, text: currentStepSpeech(), fixed: true })
    } else voice.newStep({ id: `step-${Date.now()}`, stepId: step.id, text: currentStepSpeech(), fixed: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here])
  const currentNotice = chatItems.find((i) => i.id === currentAutoId && i.kind === 'auto' && i.auto.kind === 'notice')
  const markDoneAnyway =
    !progress.finished &&
    (wiring?.kind === 'failed' || (checking && wiring.slow) || (shownResult && shownResult.showOn === shownResult.stepId))

  return (
    <WorkspaceShell
      top={
        <WorkspaceTopBar
          exitTab={exitTab}
          skillTitle={skill.title}
          progress={progress}
          deviceStatus={watch.deviceStatus}
          downloadPercent={watch.downloadPercent}
        />
      }
    >
      <div className={`ws-grid${chatOpen && !progress.finished ? ' ws-grid-chat' : ''}`}>
        <aside className="ws-left ws-panel" aria-label={chatOpen && !progress.finished ? 'Chat' : 'Tools, parts and steps'}>
          <div className="ws-left-lists" hidden={chatOpen && !progress.finished}>
            <SafetyList badges={skill.badges} />
            <ToolsList tools={tools} details={skill.toolDetails} />
            <PartsList skillId={skill.id} parts={parts} />
            <StepList
              steps={skill.steps}
              progress={progress}
              disabled={holding}
              onGo={(index) => move((p) => goToStep(p, index))}
            />
          </div>
          {!progress.finished && (
            <Chat
              sectionRef={chatRef}
              open={chatOpen}
              onOpen={openChat}
              onClose={closeChat}
              entries={entries}
              stepId={step.id}
              unread={chatOpen ? 0 : unreadCount(entries, chatSeenAt)}
              preview={chatPreview(entries, step.id)}
              noticeId={currentNotice ? currentNotice.id : null}
              questions={mine.questions}
              questionsFailed={mine.failed === true}
              choice={autoChoice}
              onChoose={chooseAutoAsk}
              answering={answering}
              limitReached={chatLimitReached(chatSent)}
              listening={listening}
              heard={heardYou}
              voiceNote={voiceNote}
              onSend={(message) => {
                voice.stopCurrent()
                void sendChat(message)
              }}
              onAskExpert={askAnExpert}
              readyId={readyPhase === 'off' ? null : readyId}
              readyCanCheck={readyPhase !== 'checking' && !readyLimitShown}
              onReady={onReadyCommand}
              panel={
                <AskExpert
                  step={{
                    skillId: skill.id,
                    skillTitle: skill.title,
                    stepId: step.id,
                    stepNumber: progress.stepIndex + 1,
                    stepTitle: step.title,
                    stepInstruction: step.instruction,
                  }}
                  captureFrame={() => (cameraOn ? grabFrameBase64(videoRef.current) : null)}
                  judgeOffer={manualOffer}
                  judgeQuestion={words.panelQuestion}
                  askRequest={askRequest}
                  onPanelChange={onPanelChange}
                  sendBlocked={manualSendBlocked(autoChoice, stepQuestions) ? MANUAL_SEND_BLOCKED : null}
                />
              }
            />
          )}
        </aside>

        <section className="ws-center" aria-label="Camera">
          <div className="ws-camera">
            <video ref={videoRef} autoPlay playsInline muted hidden={!cameraOn} />
            {!cameraOn && (
              <p className="ws-camera-off">Start the camera so Surtrix Tech can watch the bench with you.</p>
            )}
            <span className="ws-corner ws-corner-left" aria-hidden="true" />
            <span className="ws-corner ws-corner-right" aria-hidden="true" />
            {cameraOn && (
              <div className="ws-camera-tags">
                <span className="ws-tag ws-tag-rec">
                  <i className="ws-rec" aria-hidden="true" />
                  REC
                </span>
                {watch.deviceStatus === 'available' && !progress.finished && (
                  <span className="ws-tag">
                    <i className="ws-dot" aria-hidden="true" />
                    ON DEVICE · WATCHING THE BENCH
                  </span>
                )}
              </div>
            )}
            <div className="ws-now">
              <div className="ws-now-text">
                <p className="ws-mono ws-now-label">
                  <i className="ws-dot" aria-hidden="true" />
                  NOW
                </p>
                <p className="ws-now-instruction">{progress.finished ? 'All steps done.' : step.instruction}</p>
                {!progress.finished && <BenchLine watch={watch} cameraOn={cameraOn} startCamera={words.startCamera} />}
              </div>
              {!progress.finished && cameraOn && watch.look && (
                <span className="ws-mono ws-now-meta">
                  {(sourceText[watch.look.source] ?? watch.look.source).toUpperCase()} ·{' '}
                  {watch.look.ms.toLocaleString('en-US')} MS
                </span>
              )}
            </div>
          </div>
          <div className="ws-camera-controls">
            {cameraOn ? (
              <button type="button" className="ws-pill" onClick={stopCamera}>
                Stop camera
              </button>
            ) : (
              <button type="button" className="ws-pill ws-pill-yellow" onClick={startCamera} disabled={cameraStarting}>
                {cameraStarting ? 'Starting camera' : 'Start camera'}
              </button>
            )}
            {cameraOn && cameraCount > 1 && (
              <button type="button" className="ws-pill" onClick={switchCamera} disabled={cameraStarting}>
                Switch camera
              </button>
            )}
            <ListeningToggle
              listening={listening}
              heard={heardYou}
              note={chatInView ? null : voiceNote}
              noVoiceCheck={noVoiceCheck}
            />
            <CoachVoiceToggle voice={voice} />
            <p className="ws-privacy">Video and voice stay on this device. A photo goes to the cloud when Get ready checks your bench, you check a step, or you ask in the chat.</p>
          </div>
          {cameraError && <p className="ws-error">Could not open the camera. Check the browser has permission to use it.</p>}
          {/* Get ready under the camera on stacked layouts (Nov 30): on a phone the chat is far below,
              so its latest line and choices show here too. Hidden where the chat sits beside the camera. */}
          {readyPhase !== 'off' && (
            <div className="ws-ready-bar" role="group" aria-label="Get ready" ref={readyBarRef}>
              <p>{chatItems.findLast((i) => i.kind === 'get-ready')?.text}</p>
              <div className="ws-note-actions">
                {readyPhase !== 'checking' && !readyLimitShown && (
                  <button type="button" className="ws-pill" onClick={() => onReadyCommand('check again')}>
                    Check again
                  </button>
                )}
                <button type="button" className="ws-pill ws-pill-yellow" onClick={() => onReadyCommand('ready')}>
                  Ready
                </button>
                <button type="button" className="ws-pill" onClick={() => onReadyCommand('skip')}>
                  Skip
                </button>
              </div>
            </div>
          )}
        </section>

        <aside className="ws-right" aria-label="This step">
          {progress.finished ? (
            <section className="ws-panel ws-stepcard">
              <p className="ws-mono ws-step-count">ALL STEPS DONE</p>
              <h2>{skill.title}</h2>
              <p>You finished every step.</p>
              <div className="ws-step-actions">
                <button type="button" className="ws-pill ws-pill-yellow ws-wide" onClick={() => move(() => startProgress(skill.steps.length))}>
                  Start again
                </button>
                <BackToSkills tab={exitTab} className="ws-pill ws-wide" />
              </div>
            </section>
          ) : (
            <section className="ws-panel ws-stepcard">
              <p className="ws-mono ws-step-count">
                STEP {progress.stepIndex + 1} OF {skill.steps.length}
                {progress.done[progress.stepIndex] && <span className="ws-done-mark">DONE</span>}
              </p>
              <h2>{step.title}</h2>
              {DRAFTED_SKILL_IDS.has(skill.id) && <p className="ws-drafted">{AI_DRAFTED_LINE}. Ask an expert before any risky step.</p>}
              {/* The learner's own skill (Create a skill or Do something new): no expert checked it. */}
              {skill.mine && !skill.published && <p className="ws-drafted">Your own skill, not checked by an expert. Ask one before any risky step.</p>}
              <SafetyBadges badges={step.badges} className="ws-step-badges" />
              <p className="ws-instruction">{step.instruction}</p>
              {step.parts.length > 0 && (
                <div className="ws-need">
                  <span className="ws-mono">YOU NEED</span>
                  {step.parts.map((part) => (
                    <span key={part} className="ws-chip">
                      {part}
                    </span>
                  ))}
                </div>
              )}
              <div className="ws-done-when">
                <p className="ws-mono">DONE WHEN</p>
                <p>{step.doneWhen}</p>
              </div>
              <button type="button" className="ws-pill ws-pill-yellow ws-wide" onClick={markDone} disabled={checking}>
                Mark step done
              </button>
              {markDoneAnyway && (
                <button type="button" className="ws-pill ws-wide" onClick={() => move(markStepDone)}>
                  Mark done anyway
                </button>
              )}
              <div className="ws-step-actions">
                <button type="button" className="ws-pill" onClick={() => move(goBack)} disabled={isFirst || holding}>
                  Back
                </button>
                <button type="button" className="ws-pill" onClick={() => move(goNext)} disabled={isLast || holding}>
                  Next
                </button>
              </div>
            </section>
          )}

          <section className="ws-panel ws-wiring" aria-labelledby="ws-wiring-heading">
            <div className="ws-card-head">
              <h2 id="ws-wiring-heading">{words.heading}</h2>
              <span className="ws-tag">IN THE CLOUD</span>
            </div>
            <WiringCard wiring={wiring} shown={shownResult} cameraOn={cameraOn} words={words} />
          </section>

          {/* A new step starts the rotation again with that step's answers first. */}
          <ExpertsCard key={step.id} state={experts} />
        </aside>
      </div>
    </WorkspaceShell>
  )
}

const sourceText: Record<string, string> = {
  [InferenceSource.ON_DEVICE]: 'On device',
  [InferenceSource.IN_CLOUD]: 'Cloud',
}

// The small line under NOW: the latest bench read from Gemini Nano, or why there is none.
function BenchLine({ watch, cameraOn, startCamera }: { watch: BenchWatch; cameraOn: boolean; startCamera: string }) {
  if (watch.deviceStatus === 'unavailable') {
    return <p className="ws-bench">Watching the bench needs Chrome on a computer.</p>
  }
  if (watch.deviceStatus === 'downloading') {
    return (
      <p className="ws-bench">
        Getting ready to watch the bench{watch.downloadPercent === null ? '.' : `: ${watch.downloadPercent}%`}
      </p>
    )
  }
  if (!cameraOn) return <p className="ws-bench">{startCamera}</p>
  if (watch.deviceStatus !== 'available') return null
  if (watch.idle) return <p className="ws-bench">Nothing to look for on this step.</p>
  if (!watch.look) return <p className="ws-bench">Watching the bench.</p>
  return (
    <p className="ws-bench">
      <b>On the bench:</b> {describeBenchAnswer(watch.look.answer)}
    </p>
  )
}

// The Last wiring check card: the latest cloud verdict, a check running, or why there is none.
function WiringCard({
  wiring,
  shown,
  cameraOn,
  words,
}: {
  wiring: Wiring | null
  shown: Extract<Wiring, { kind: 'result' }> | null
  cameraOn: boolean
  words: ReturnType<typeof stepCheckWords>
}) {
  if (wiring?.kind === 'checking') {
    return (
      <p className="ws-wiring-line">
        {wiring.slow ? words.slow : words.checking}
      </p>
    )
  }
  if (wiring?.kind === 'failed') {
    return (
      <p className="ws-wiring-line ws-error">{words.failed}</p>
    )
  }
  if (!shown) {
    return (
      <p className="ws-wiring-line ws-quiet">
        {cameraOn ? words.markToCheck : words.cameraToCheck}
      </p>
    )
  }
  const { check, source, ms } = shown.result
  const correct = check.verdict === 'correct'
  return (
    <>
      <p className={`ws-wiring-line ${check.verdict === 'not yet' ? 'ws-not-yet' : ''}`}>
        <span aria-hidden="true">{correct ? '✓ ' : check.verdict === 'not yet' ? '✗ ' : '? '}</span>
        {wiringLine(shown.stepNumber, check, words.electronics)}
      </p>
      <p className="ws-mono ws-wiring-meta">
        {(sourceText[source] ?? source).toUpperCase()} · {ms.toLocaleString('en-US')} MS
      </p>
    </>
  )
}
