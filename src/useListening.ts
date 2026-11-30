// Talking to the Workspace (#80): Chrome's on device speech recognition. Audio never
// leaves the device: recognition runs with processLocally on and never falls back to the
// server. One listening state serves the toggle under the camera and both chat mics.
// Finished phrases are joined into one message that goes after a silence (settled j, k);
// words still being heard are never shown (settled l).
import { useEffect, useRef, useState } from 'react'
import { CHAT_MAX_LENGTH } from './chat.ts'
import {
  joinPhrases,
  listeningOn,
  refusalsAfterRun,
  spokenMessageDueIn,
  stateAfterError,
  VOICE_LANG,
  voiceBusy,
  type ListeningState,
} from './voice.ts'

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } }
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> }

type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  processLocally: boolean
  start(): void
  stop(): void
  abort(): void
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  onaudiostart: (() => void) | null
}

type Availability = 'available' | 'downloadable' | 'downloading' | 'unavailable'
type PackOptions = { langs: string[]; processLocally: boolean }

type RecognitionClass = {
  new (): Recognition
  prototype: object
  available(options: PackOptions): Promise<Availability>
  install(options: PackOptions): Promise<boolean>
}

export const PACK: PackOptions = { langs: [VOICE_LANG], processLocally: true }

// Chrome's speech recognition, only where it can run on the device.
export function onDeviceRecognition(): RecognitionClass | null {
  const g = globalThis as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass }
  const C = g.SpeechRecognition ?? g.webkitSpeechRecognition
  if (!C || typeof C.available !== 'function' || typeof C.install !== 'function') return null
  if (!('processLocally' in C.prototype)) return null
  return C
}

// After Chrome ends a recognition (silence, a pause), listening starts again this soon.
const RESTART_MS = 250
// After the coach stops speaking, listening starts again this soon, so the room's echo of
// the coach's voice has died away (#95).
const RESUME_AFTER_SPEECH_MS = 500
// Words still coming in, finished or not, count as the learner talking until this long
// after the last ones, so the coach never starts over a sentence half said (#95).
const HEARING_QUIET_MS = 1500

export type Listening = {
  state: ListeningState
  // A message has been heard and waits for the silence that ends it.
  waiting: boolean
  // Words are coming in now, finished or not (#95).
  hearing: boolean
  // Turns listening on (needs a tap: the first time it gets the language pack ready) or off.
  toggle: () => void
  // The same, one way each, for Start camera and Stop camera (#92). Both do nothing when
  // listening is already that way. Given the camera starting, turnOn gets voice ready in
  // the tap but starts the recogniser only once the camera is live, so the camera's prompt
  // comes first and the recogniser asks for the microphone after it; a camera that fails
  // leaves listening off.
  turnOn: (cameraLive?: Promise<boolean>) => void
  turnOff: () => void
  // Drops the message waiting for its silence; true when there was one.
  drop: () => boolean
  // While the coach speaks (#95): the recogniser stops, so it never hears the coach, and
  // starts again shortly after. Not a stop: messages already heard still go, and it never
  // counts toward the busy line. Listening stays on meanwhile.
  hold: (on: boolean) => void
  held: boolean
  // Goes up each time listening stops (turned off, the tab hidden, the mic refused): a
  // message heard before a stop is never sent (Tino, Nov 21, settled r).
  stops: () => number
}

// The message being heard: its finished phrases, when the first came and when any words
// were last heard.
type Pending = { phrases: string[]; firstAt: number; lastHeardAt: number }

// onMessage gets each spoken message once it is due. onTurnOn runs inside the tap that
// turns listening on.
export function useListening(onMessage: (text: string) => void, onTurnOn?: () => void): Listening {
  const [state, setState] = useState<ListeningState>(() => (onDeviceRecognition() ? 'off' : 'unsupported'))
  const [waiting, setWaiting] = useState(false)
  const pendingRef = useRef<Pending | null>(null)
  const stopsRef = useRef(0)
  const dueTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const onMessageRef = useRef(onMessage)
  // Whether the learner wants it on; the recogniser running now, if any.
  const wantRef = useRef(false)
  // True once the language pack is ready for this time listening was turned on, so a tab
  // shown again during the download never starts listening early.
  const readyRef = useRef(false)
  const recognitionRef = useRef<Recognition | null>(null)
  // The busy rule (#92): runs of the recogniser in a row that ended before any audio.
  const refusalsRef = useRef(0)
  // Counts each turn on: one still getting ready when a later one began gives way to it, so
  // an earlier camera never starts the recogniser for a later one (#92).
  const turnOnsRef = useRef(0)
  // The coach is speaking (#95).
  const heldRef = useRef(false)
  const [held, setHeld] = useState(false)
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [hearing, setHearing] = useState(false)
  const hearingTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    onMessageRef.current = onMessage
  })

  // The waiting message goes now, if there is one.
  function sendPending() {
    clearTimeout(dueTimerRef.current)
    const pending = pendingRef.current
    pendingRef.current = null
    setWaiting(false)
    const text = pending ? joinPhrases(pending.phrases) : ''
    if (text !== '') onMessageRef.current(text)
  }

  // Sends the waiting message when it is due, or sets a timer for then.
  function scheduleSend(now: number) {
    clearTimeout(dueTimerRef.current)
    const pending = pendingRef.current
    if (!pending) return
    const text = joinPhrases(pending.phrases)
    const dueIn = spokenMessageDueIn({ ...pending, text }, now, CHAT_MAX_LENGTH)
    if (dueIn === 0) sendPending()
    else dueTimerRef.current = setTimeout(() => scheduleSend(Date.now()), dueIn)
  }

  // Listening stops: what was heard and not yet sent goes nowhere, here and in the
  // messages already handed on (they carry the count from before).
  function stopListening() {
    stopsRef.current++
    stopRecognition()
  }

  // Ends the recogniser and drops words still waiting for their silence.
  function stopRecognition() {
    clearTimeout(dueTimerRef.current)
    pendingRef.current = null
    setWaiting(false)
    clearTimeout(hearingTimerRef.current)
    setHearing(false)
    const r = recognitionRef.current
    recognitionRef.current = null
    if (!r) return
    r.onresult = r.onerror = r.onend = r.onaudiostart = null
    r.abort()
  }

  function begin(C: RecognitionClass) {
    stopRecognition()
    refusalsRef.current = 0
    // While the coach speaks, the recogniser waits: the end of the hold starts it.
    if (heldRef.current) {
      setState(document.visibilityState === 'hidden' ? 'paused' : 'listening')
      return
    }
    // Whether audio started in this run of the recogniser.
    let heardAudio = false
    const r = new C()
    r.lang = VOICE_LANG
    r.continuous = true
    r.interimResults = true
    // On the device only: never the server.
    r.processLocally = true
    r.onresult = (event) => {
      const now = Date.now()
      const pending = pendingRef.current
      // Any words heard, finished or not, keep the message waiting.
      if (pending) pending.lastHeardAt = now
      setHearing(true)
      clearTimeout(hearingTimerRef.current)
      hearingTimerRef.current = setTimeout(() => setHearing(false), HEARING_QUIET_MS)
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        const text = result[0].transcript.trim()
        if (!result.isFinal || text === '') continue
        if (pendingRef.current) pendingRef.current.phrases.push(text)
        else pendingRef.current = { phrases: [text], firstAt: now, lastHeardAt: now }
        setWaiting(true)
      }
      scheduleSend(now)
    }
    r.onerror = (event) => {
      const stopped = stateAfterError(event.error)
      if (stopped) {
        wantRef.current = false
        stopListening()
        setState(stopped)
      }
      // Anything else (no speech, a pause, a refusal): the end handler starts listening
      // again, and counts a refusal.
    }
    r.onaudiostart = () => {
      heardAudio = true
      refusalsRef.current = 0
    }
    r.onend = () => {
      if (recognitionRef.current !== r || !wantRef.current || document.visibilityState === 'hidden') return
      refusalsRef.current = refusalsAfterRun(refusalsRef.current, heardAudio)
      if (voiceBusy(refusalsRef.current)) {
        wantRef.current = false
        stopListening()
        setState('busy')
        return
      }
      setTimeout(() => {
        if (recognitionRef.current !== r || !wantRef.current || document.visibilityState === 'hidden') return
        heardAudio = false
        try {
          r.start()
        } catch {
          // Already started.
        }
      }, RESTART_MS)
    }
    recognitionRef.current = r
    if (document.visibilityState === 'hidden') {
      setState('paused')
      return
    }
    r.start()
    setState('listening')
  }

  async function getReady(cameraLive?: Promise<boolean>) {
    const thisTurnOn = ++turnOnsRef.current
    const C = onDeviceRecognition()
    if (!C) {
      setState('unsupported')
      return
    }
    wantRef.current = true
    readyRef.current = false
    setState('preparing')
    try {
      if ((await C.available(PACK)) === 'unavailable') {
        wantRef.current = false
        setState('unsupported')
        return
      }
      // Until a site calls install(), available() says "downloadable" even when the pack is
      // there, so it is always called; it returns at once when the pack is ready.
      if (!(await C.install(PACK))) {
        wantRef.current = false
        setState('failed')
        return
      }
    } catch (e) {
      console.error('Getting voice ready failed', e)
      wantRef.current = false
      setState('failed')
      return
    }
    if (!wantRef.current || thisTurnOn !== turnOnsRef.current) return
    if (cameraLive && !(await cameraLive)) {
      if (!wantRef.current || thisTurnOn !== turnOnsRef.current) return
      wantRef.current = false
      setState('off')
      return
    }
    if (!wantRef.current || thisTurnOn !== turnOnsRef.current) return
    readyRef.current = true
    begin(C)
  }

  // Each runs inside the tap: the language pack and Nano need it.
  function turnOn(cameraLive?: Promise<boolean>) {
    if (wantRef.current || state === 'unsupported') return
    onTurnOn?.()
    void getReady(cameraLive)
  }

  function turnOff() {
    if (!wantRef.current) return
    wantRef.current = false
    stopListening()
    setState('off')
  }

  function toggle() {
    if (listeningOn(state)) turnOff()
    else turnOn()
  }

  // Paused while the tab is hidden, back when it shows again.
  useEffect(() => {
    const onVisibility = () => {
      const C = onDeviceRecognition()
      if (!wantRef.current || !readyRef.current || !C) return
      if (document.visibilityState === 'hidden') {
        stopListening()
        setState('paused')
      } else begin(C)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  })

  // Leaving the Workspace stops listening.
  useEffect(
    () => () => {
      wantRef.current = false
      clearTimeout(holdTimerRef.current)
      clearTimeout(hearingTimerRef.current)
      stopRecognition()
    },
    [],
  )

  function hold(on: boolean) {
    if (heldRef.current === on) return
    heldRef.current = on
    setHeld(on)
    clearTimeout(holdTimerRef.current)
    if (on) {
      // The coach waits for words still waiting to go, so normally there are none; any
      // left go as they are rather than being lost.
      if (pendingRef.current) sendPending()
      stopRecognition()
      return
    }
    holdTimerRef.current = setTimeout(() => {
      const C = onDeviceRecognition()
      if (heldRef.current || !wantRef.current || !readyRef.current || !C || document.visibilityState === 'hidden') return
      begin(C)
    }, RESUME_AFTER_SPEECH_MS)
  }

  function drop(): boolean {
    const had = pendingRef.current !== null
    clearTimeout(dueTimerRef.current)
    pendingRef.current = null
    setWaiting(false)
    return had
  }

  return { state, waiting, hearing, toggle, turnOn, turnOff, drop, hold, held, stops: () => stopsRef.current }
}
