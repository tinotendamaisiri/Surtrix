// The chat's notification for the AI asking an expert by itself (#65, #74): the first time
// notice, what the AI is doing about an unsure check, and the saved answer it found. The
// expert's reply shows as its own notification in the chat.
import { InferenceSource } from 'firebase/ai'
import { autoAskStatus, type AutoAsk } from './autoAsk.ts'
import type { ChatQuestion } from './chat.ts'
import ExpertByline from './ExpertByline.tsx'

const sourceLabel: Record<string, string> = {
  [InferenceSource.ON_DEVICE]: 'ON DEVICE',
  [InferenceSource.IN_CLOUD]: 'IN THE CLOUD',
}

type Props = {
  autoAsk: AutoAsk
  // The question it is waiting on, from this learner's questions on the step, if known.
  asked: ChatQuestion | undefined
  // Only the current notice takes a choice.
  onChoose?: (choice: 'on' | 'off') => void
  // Whether the learner is on the run's step.
  onStep: boolean
}

export default function AutoAskCard({ autoAsk, asked, onChoose, onStep }: Props) {
  if (autoAsk.kind === 'notice') {
    return (
      <div className="ws-note" role="region" aria-label="Ask experts for me">
        <p className="ws-mono ws-note-label">SURTRIX AI COACH · NOT SURE · IN THE CLOUD</p>
        <p>{autoAsk.said}</p>
        <p>
          When the AI is not sure, Surtrix Tech can ask a Surtrix Tech expert for you. A photo of your bench, this step and, when
          you asked in the chat, your message go to the expert. You can turn this off at any time.
        </p>
        {onChoose && (
          <div className="ws-note-actions">
            <button type="button" className="ws-pill ws-pill-yellow" onClick={() => onChoose('on')}>
              Ask experts for me
            </button>
            <button type="button" className="ws-pill" onClick={() => onChoose('off')}>
              Not now
            </button>
          </div>
        )}
      </div>
    )
  }

  if (autoAsk.kind === 'saved') {
    const { answer, source, ms } = autoAsk.pick
    return (
      <div className="ws-note ws-note-expert">
        <p className="ws-mono ws-note-label">FROM A REAL EXPERT · SAVED ANSWER</p>
        <ExpertByline name={answer.expertName} />
        <p>{answer.answer}</p>
        {answer.photoUrl && <img className="ws-answer-photo" src={answer.photoUrl} alt="The expert's photo" />}
        <p className="ws-note-meta">
          <span className="ws-mono">
            PICKED {sourceLabel[source] ?? source.toUpperCase()} · {ms.toLocaleString('en-US')} MS
          </span>
        </p>
      </div>
    )
  }

  // The AI is asking a real expert by itself: said plainly, with the bench photo it sent.
  if (autoAsk.kind === 'asking' || autoAsk.kind === 'queued' || autoAsk.kind === 'still-waiting') {
    const photo = autoAsk.frame ? `data:image/jpeg;base64,${autoAsk.frame}` : asked?.frameUrl
    return (
      <div className="ws-note" aria-live="polite">
        <p className="ws-mono ws-note-label">SURTRIX AI COACH · NOT SURE</p>
        <p className="ws-note-headline">
          {asked?.reply ? 'Not sure about this, so I asked a real expert.' : 'Not sure about this, asking a real expert…'}
        </p>
        {photo && <img className="ws-note-photo" src={photo} alt="The bench photo sent to the expert" />}
        <p className="ws-note-said">{autoAsk.said}</p>
        <p className="ws-note-status">
          {asked?.reply
            ? 'A real expert answered below.'
            : autoAsk.kind === 'asking'
              ? 'Waiting for a real expert to answer.'
              : autoAskStatus(autoAsk.kind, onStep)}
        </p>
      </div>
    )
  }

  return (
    <div className="ws-note" aria-live="polite">
      <p className="ws-mono ws-note-label">SURTRIX AI COACH · NOT SURE</p>
      <p>{autoAsk.said}</p>
      <p className="ws-note-status">{asked?.reply ? 'A real expert answered below.' : autoAskStatus(autoAsk.kind, onStep)}</p>
    </div>
  )
}
