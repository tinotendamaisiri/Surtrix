// The Workspace chat (#74), at the bottom of the left column: a bar with the latest message
// when closed; when open, the whole column, with Ask an Expert, the "Ask experts for me"
// switch, the messages and a text box. The open chat stays mounted while closed, so an
// unsent question to an expert is kept.
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react'
import { InferenceSource } from 'firebase/ai'
import AutoAskCard from './AutoAskCard.tsx'
import ExpertByline from './ExpertByline.tsx'
import type { ReadyCommand } from './getReady.ts'
import { replyFailedText } from './coachVoice.ts'
import { HeardYou, ListeningTag, MicButton, VoiceNoteLine } from './Listening.tsx'
import type { Listening } from './useListening.ts'
import type { VoiceNote } from './voice.ts'
import type { AutoAskChoice } from './autoAsk.ts'
import {
  CHAT_LIMIT_TEXT,
  CHAT_MAX_LENGTH,
  ON_DEVICE_NOTE,
  type ChatEntry,
  type ChatQuestion,
} from './chat.ts'

const sourceLabel: Record<string, string> = {
  [InferenceSource.ON_DEVICE]: 'ON DEVICE',
  [InferenceSource.IN_CLOUD]: 'IN THE CLOUD',
}

type Props = {
  open: boolean
  onOpen: () => void
  onClose: () => void
  entries: ChatEntry[]
  unread: number
  preview: string
  // The step the learner is on: Ask an expert shows only on its replies.
  stepId: string
  // The current first time notice, the one notification that takes a choice.
  noticeId: string | null
  // This learner's questions on the step, for the notifications waiting on one.
  questions: ChatQuestion[]
  questionsFailed: boolean
  choice: AutoAskChoice
  onChoose: (choice: 'on' | 'off') => void
  answering: boolean
  // The session's message limit is reached: the text box is off.
  limitReached: boolean
  // Voice (#80): one listening state for both mics and the tag.
  listening: Listening
  // A spoken message heard and not yet sent or let go: a sign with no words (settled l).
  heard: boolean
  // The quiet note after a spoken message that did not go (settled n, o).
  voiceNote: { note: VoiceNote; id: number } | null
  onSend: (message: string) => void
  // Opens the Ask an Expert panel, with the learner's message when it came from a reply.
  onAskExpert: (question: string) => void
  // The Ask an Expert panel, shown above the text box.
  panel: ReactNode
  // Get ready (getReady.ts): the line that takes the learner's choice while it runs, whether
  // Check again is offered (not while checking, nor past the limit), and the choice.
  readyId: string | null
  readyCanCheck: boolean
  onReady: (command: ReadyCommand) => void
  sectionRef?: Ref<HTMLElement>
}

type EntryProps = Pick<Props, 'stepId' | 'noticeId' | 'questions' | 'onChoose' | 'onAskExpert' | 'readyId' | 'readyCanCheck' | 'onReady'>

export default function Chat({ sectionRef, ...props }: Props) {
  const { open, entries, unread, preview, answering } = props
  const [message, setMessage] = useState('')
  const listRef = useRef<HTMLOListElement>(null)

  // The newest message stays in view.
  const count = entries.length
  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [open, count, answering])

  function send(e: FormEvent) {
    e.preventDefault()
    if (answering || props.limitReached || message.trim() === '') return
    props.onSend(message)
    setMessage('')
  }

  return (
    <section className={`ws-chat${open ? ' ws-chat-open' : ''}`} aria-label="Chat" ref={sectionRef}>
      <div className="ws-chatbar" hidden={open}>
        <ChatIcon />
        <div className="ws-chatbar-text">
          <p className="ws-chatbar-title">
            Chat
            {unread > 0 && (
              <span className="ws-chat-badge" aria-label={`${unread} new`}>
                {unread}
              </span>
            )}
          </p>
          <p className="ws-chatbar-preview">{preview}</p>
        </div>
        <MicButton listening={props.listening} />
        <button type="button" className="ws-pill" onClick={props.onOpen}>
          Open
        </button>
      </div>

      <div className="ws-chat-body" hidden={!open}>
        <div className="ws-chat-head">
          <div className="ws-chat-head-row">
            <div className="ws-chat-title">
              <h2>Chat</h2>
              <ListeningTag listening={props.listening} />
            </div>
            <div className="ws-chat-head-actions">
              <button type="button" className="ws-pill ws-pill-gold" onClick={() => props.onAskExpert('')}>
                Ask an Expert
              </button>
              <button type="button" className="ws-pill" onClick={props.onClose}>
                Close
              </button>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={props.choice === 'on'}
            className="ws-switch"
            onClick={() => props.onChoose(props.choice === 'on' ? 'off' : 'on')}
          >
            <span className="ws-switch-track" aria-hidden="true">
              <i />
            </span>
            Ask experts for me
          </button>
        </div>

        <ol className="ws-chat-messages" ref={listRef} aria-live="polite">
          {entries.map((entry) => (
            <li key={entry.id} className={entryClass(entry)}>
              <Entry
                entry={entry}
                stepId={props.stepId}
                noticeId={props.noticeId}
                questions={props.questions}
                onChoose={props.onChoose}
                onAskExpert={props.onAskExpert}
                readyId={props.readyId}
                readyCanCheck={props.readyCanCheck}
                onReady={props.onReady}
              />
            </li>
          ))}
        </ol>

        {props.questionsFailed && (
          <p className="ws-error ws-chat-error">Could not load your questions. Reload the page to try again.</p>
        )}
        {props.panel}

        {props.limitReached && (
          <div className="ws-chat-limit" role="status">
            <p>{CHAT_LIMIT_TEXT}</p>
            <button type="button" className="ws-pill ws-pill-gold" onClick={() => props.onAskExpert('')}>
              Ask an expert
            </button>
          </div>
        )}
        <div className="ws-chat-voice">
          <HeardYou heard={props.heard} announce={false} />
          <VoiceNoteLine note={open ? props.voiceNote : null} />
        </div>
        <form className="ws-chat-input" onSubmit={send}>
          <label htmlFor="ws-chat-message" className="ws-visually-hidden">
            Message
          </label>
          <input
            id="ws-chat-message"
            type="text"
            placeholder={
              props.limitReached
                ? 'Message limit reached'
                : props.listening.state === 'unsupported'
                  ? 'Type a question'
                  : 'Type, or just talk'
            }
            autoComplete="off"
            maxLength={CHAT_MAX_LENGTH}
            // Words still being heard never show here (settled l).
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            disabled={props.limitReached}
          />
          <MicButton listening={props.listening} />
          <button
            type="submit"
            className="ws-chat-send"
            aria-label="Send"
            disabled={answering || props.limitReached || message.trim() === ''}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14" />
              <path d="m13 6 6 6-6 6" />
            </svg>
          </button>
        </form>
      </div>
    </section>
  )
}

function entryClass(entry: ChatEntry): string {
  switch (entry.kind) {
    case 'step':
      return 'ws-chat-step'
    case 'typed':
    case 'asked':
      return 'ws-msg ws-msg-you'
    case 'thinking':
    case 'reply':
    case 'reply-failed':
    case 'bench':
    case 'to-expert':
    case 'get-ready':
      return 'ws-msg ws-msg-ai'
    default:
      return 'ws-chat-note'
  }
}

function Entry({ entry, ...props }: { entry: ChatEntry } & EntryProps) {
  switch (entry.kind) {
    case 'step':
      return (
        <p className="ws-mono">
          {entry.stepNumber > 0 ? `STEP ${entry.stepNumber} · ${entry.title}` : 'ANOTHER STEP'}
        </p>
      )
    case 'typed':
      return (
        <>
          <p className="ws-mono ws-msg-label">{entry.spoken ? 'YOU SAID' : 'YOU TYPED'}</p>
          <p>{entry.text}</p>
        </>
      )
    case 'asked': {
      const q = entry.question
      return (
        <>
          <p className="ws-mono ws-msg-label">YOU ASKED AN EXPERT</p>
          {q.frameUrl && <img className="ws-msg-photo" src={q.frameUrl} alt="The photo you sent" />}
          <p>{q.question}</p>
          <p className="ws-msg-status">
            Asked {formatTime(q.createdAt)}
            {q.status === 'open' && (q.sent ? ', waiting for an expert to answer' : ', sending')}
          </p>
        </>
      )
    }
    case 'thinking':
      return <p className="ws-msg-status">Thinking…</p>
    case 'reply': {
      const { answer, source } = entry
      return (
        <>
          <p className="ws-mono ws-msg-label">
            <i className="ws-dot" aria-hidden="true" />
            {sourceLabel[source] ?? source.toUpperCase()}
          </p>
          {answer.text && <p>{answer.text}</p>}
          {answer.savedAnswer && (
            <div className="ws-msg-saved">
              <p className="ws-mono ws-note-label">FROM A REAL EXPERT · SAVED ANSWER</p>
              <ExpertByline name={answer.savedAnswer.expertName} />
              <p>{answer.savedAnswer.answer}</p>
              {answer.savedAnswer.photoUrl && <img className="ws-answer-photo" src={answer.savedAnswer.photoUrl} alt="The expert's photo" />}
            </div>
          )}
          {entry.partWarning && <p className="ws-msg-warning">{entry.partWarning}</p>}
          {source === InferenceSource.ON_DEVICE && <p className="ws-msg-device">{ON_DEVICE_NOTE}</p>}
          {answer.unsure && entry.stepId === props.stepId && (
            <button type="button" className="ws-pill ws-pill-gold" onClick={() => props.onAskExpert(entry.question)}>
              Ask an expert
            </button>
          )}
        </>
      )
    }
    case 'reply-failed':
      return (
        <>
          <p>{replyFailedText(entry.reason)}</p>
          {entry.stepId === props.stepId && (
            <button type="button" className="ws-pill ws-pill-gold" onClick={() => props.onAskExpert(entry.question)}>
              Ask an expert
            </button>
          )}
        </>
      )
    case 'bench':
      return (
        <>
          <p className="ws-mono ws-msg-label">
            <i className="ws-dot" aria-hidden="true" />
            {sourceLabel[InferenceSource.ON_DEVICE]}
          </p>
          <p>{entry.text}</p>
        </>
      )
    case 'to-expert':
      return (
        <>
          <p className="ws-mono ws-msg-label">SURTRIX AI COACH</p>
          <p>{entry.text}</p>
        </>
      )
    case 'get-ready':
      return (
        <>
          <p className="ws-mono ws-msg-label">
            SURTRIX AI COACH · GET READY
            {entry.source && ` · ${sourceLabel[entry.source] ?? entry.source.toUpperCase()}`}
          </p>
          <p className={entry.checking ? 'ws-msg-status' : undefined}>{entry.text}</p>
          {entry.id === props.readyId && (
            <div className="ws-note-actions">
              {props.readyCanCheck && (
                <button type="button" className="ws-pill" onClick={() => props.onReady('check again')}>
                  Check again
                </button>
              )}
              <button type="button" className="ws-pill ws-pill-yellow" onClick={() => props.onReady('ready')}>
                Ready
              </button>
              <button type="button" className="ws-pill" onClick={() => props.onReady('skip')}>
                Skip
              </button>
            </div>
          )}
        </>
      )
    case 'auto': {
      const id = 'questionId' in entry.auto ? entry.auto.questionId : null
      return (
        <AutoAskCard
          autoAsk={entry.auto}
          asked={id ? props.questions.find((q) => q.id === id) : undefined}
          onChoose={entry.id === props.noticeId ? props.onChoose : undefined}
          onStep={entry.auto.stepId === props.stepId}
        />
      )
    }
    case 'judge-asked': {
      const q = entry.question
      return (
        <div className="ws-note">
          <p className="ws-mono ws-note-label">SURTRIX AI COACH · NOT SURE</p>
          <p className="ws-note-headline">
            {q.reply ? 'Not sure about this, so I asked a real expert.' : 'Not sure about this, asking a real expert…'}
          </p>
          {q.frameUrl && <img className="ws-note-photo" src={q.frameUrl} alt="The bench photo sent to the expert" />}
          {q.judgeSaid && <p className="ws-note-said">{q.judgeSaid}</p>}
          <p className="ws-note-status">{q.reply ? 'A real expert answered below.' : 'Waiting for a real expert to answer.'}</p>
        </div>
      )
    }
    case 'expert-reply': {
      const reply = entry.question.reply
      return (
        <div className="ws-note ws-note-expert">
          <p className="ws-mono ws-note-label">FROM A REAL EXPERT</p>
          <ExpertByline name={reply?.expertName ?? ''} />
          <p>{reply?.text}</p>
          {reply?.photoUrl && <img className="ws-answer-photo" src={reply.photoUrl} alt="The expert's photo" />}
        </div>
      )
    }
  }
}

function formatTime(date: Date | null): string {
  return date ? date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''
}

function ChatIcon() {
  return (
    <svg className="ws-chat-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
    </svg>
  )
}
