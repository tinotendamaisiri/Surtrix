// The expert dashboard at #expert (#20, redesigned in #105 to the approved design): an
// expert signs in with Google, sees their skills (published and drafts) with stats, and
// answers the open questions, with an optional photo. Since #52 the expert also makes
// skills (on the Create a skill screen) and publishes or unpublishes their own.
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { listSkillsBy, setSkillPublished, type SkillSummary } from './skills'
import {
  AlreadyAnsweredError,
  answeredBy,
  readQuestion,
  REPLY_MAX_LENGTH,
  REPLY_PHOTO_MAX_BYTES,
  replyProblem,
  replyToQuestion,
  signOutExpert,
  watchExpertStatus,
  watchOpenQuestions,
  type AnsweredReply,
  type Expert,
  type ExpertStatus,
  type OpenQuestion,
} from './experts'
import { answeredLine, dashboardTitle, learnersHelped, newQuestions, skillsInTab, stepsLine, tabCounts, timeAgo, tradeLine, type SkillsTab } from './expertDashboard.ts'
import { askForNotifications, notificationsState, notifyNewQuestion, playChime, unlockChime, watchNotificationsState, type NotificationsState } from './newQuestionAlert.ts'
import { shrinkPhoto } from './photo.ts'
import { shownQuestion } from './questionWording.ts'
import { markExpertActive } from './phoneAlerts.ts'
import { BADGES, CARD_BADGES, type BadgeId } from './safety.ts'
import SafetyBadges from './SafetyBadges.tsx'
import { catalogImage, DRAFTED_SKILL_IDS } from './skillCatalog.ts'
import { coachHash, editSkillHash, expertQuestionHash, NEW_SKILL_HASH, SKILLS_HASH } from './screenAddress.ts'
import { GoogleSignInButton } from './Account.tsx'
import Wordmark from './Wordmark.tsx'
import './ExpertDashboard.css'

const QUESTIONS_ID = 'xd-questions'

// questionId: opened from a phone alert's link (#129); the dashboard scrolls to that question
// and opens its answer box once the expert is signed in.
export default function ExpertDashboard({ questionId }: { questionId?: string }) {
  const [status, setStatus] = useState<ExpertStatus>({ state: 'checking' })
  const [error, setError] = useState<string | null>(null)

  useEffect(
    () =>
      watchExpertStatus(setStatus, (e) => {
        console.error('Could not check the expert account', e)
        setError('Could not check your account. Reload the page to try again.')
      }),
    [],
  )

  async function signOut() {
    setError(null)
    await signOutExpert().catch((e) => {
      console.error('Sign out failed', e)
      setError('Could not sign out. Please try again.')
    })
  }

  if (status.state === 'expert') {
    return <ExpertHome expert={{ userId: status.userId, name: status.name }} onSignOut={signOut} error={error} questionId={questionId} />
  }

  // Before the dashboard, the account card sits in the middle of the space under the
  // header, on phones too (#120).
  return (
    <div className="xd xd-signin">
      <header className="xd-header">
        <HeaderBrand />
        <nav className="xd-nav" aria-label="Pages">
          <a className="xd-navpill" href={SKILLS_HASH}>
            Skills library
          </a>
        </nav>
      </header>
      <main className="xd-wrap xd-signin-wrap">
        <section className="xd-panel xd-account">
          <p className="xd-lbl">EXPERT DASHBOARD</p>
          {status.state === 'checking' && <p className="xd-muted">Checking your account</p>}
          {status.state === 'signed-out' && (
            <>
              <h1>For Surtrix Tech experts</h1>
              <p>Sign in with the Google account the Surtrix Tech team added.</p>
              <GoogleSignInButton className="xd-btn xd-primary">Sign in with Google</GoogleSignInButton>
              <p className="xd-muted">
                The skills and questions you made in this browser as a guest stay yours when you sign in. If your Google
                account already uses Surtrix Tech, you choose whether to switch to it. Signing in alone does not make you an
                expert: the Surtrix Tech team adds each expert.
              </p>
            </>
          )}
          {status.state === 'not-expert' && (
            <>
              <h1>Not a Surtrix Tech expert yet</h1>
              <p>
                Your user id is <code>{status.userId}</code>. Send it to the Surtrix Tech team to be added.
              </p>
              <button type="button" className="xd-btn" onClick={signOut}>
                Sign out
              </button>
            </>
          )}
          {error && <p className="xd-error">{error}</p>}
        </section>
      </main>
    </div>
  )
}

function HeaderBrand() {
  return (
    <div className="xd-brand">
      <a href="#" aria-label="Surtrix Tech home">
        <Wordmark white />
      </a>
      <span className="xd-lbl xd-brand-label">EXPERT</span>
    </div>
  )
}

// The signed in expert's dashboard: header, welcome with stats, their skills, the open
// questions and the badge key.
function ExpertHome({ expert, onSignOut, error, questionId }: { expert: Expert; onSignOut: () => void; error: string | null; questionId?: string }) {
  const [skills, setSkills] = useState<SkillSummary[] | null>(null)
  const [skillsFailed, setSkillsFailed] = useState(false)
  const [questions, setQuestions] = useState<OpenQuestion[] | null>(null)
  const [questionsFailed, setQuestionsFailed] = useState(false)
  const [helped, setHelped] = useState<number | null>(null)
  const [answeredCount, setAnsweredCount] = useState(0)

  useEffect(() => {
    let onScreen = true
    listSkillsBy(expert.userId).then(
      (mine) => onScreen && setSkills(mine),
      (e) => {
        console.error('Could not list your skills', e)
        if (onScreen) setSkillsFailed(true)
      },
    )
    return () => {
      onScreen = false
    }
  }, [expert.userId])

  // New question alerts (#134): every question seen while the page is open, null until the first
  // list, whose questions were already waiting and so make no sound. A question that leaves the
  // list and comes back is not new again.
  const known = useRef<Set<string> | null>(null)
  const [notifications, setNotifications] = useState<NotificationsState>(() => notificationsState())
  useEffect(() => watchNotificationsState(setNotifications), [])
  // The first click or key press on the dashboard lets a later chime play.
  useEffect(() => {
    const unlock = () => {
      unlockChime()
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])
  useEffect(
    () =>
      watchOpenQuestions(
        (open) => {
          const fresh = newQuestions(known.current, open)
          known.current = new Set([...(known.current ?? []), ...open.map((question) => question.id)])
          if (fresh.length > 0) {
            playChime()
            for (const question of fresh) notifyNewQuestion(question, (id) => void (window.location.hash = expertQuestionHash(id)))
          }
          setQuestions(open)
          setQuestionsFailed(false)
        },
        (e) => {
          console.error('Could not list open questions', e)
          setQuestionsFailed(true)
        },
      ),
    [],
  )

  // Learners helped is read again after each answer this expert sends.
  useEffect(() => {
    let onScreen = true
    answeredBy(expert.userId).then(
      (answered) => onScreen && setHelped(learnersHelped(answered)),
      (e) => console.error('Could not count the learners helped', e),
    )
    return () => {
      onScreen = false
    }
  }, [expert.userId, answeredCount])

  // Marks this expert as on the dashboard about every minute, so the email fallback (#135) skips
  // them: while the page is in view, and in a background tab too once notifications are allowed,
  // since a new question then reaches them anyway. A failed mark only means an email may come.
  useEffect(() => {
    const mark = () => {
      if (document.visibilityState === 'visible' || notificationsState() === 'granted') {
        markExpertActive(expert.userId).catch((e) => console.warn('Could not mark the expert active', e))
      }
    }
    mark()
    const timer = setInterval(mark, 60_000)
    document.addEventListener('visibilitychange', mark)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', mark)
    }
  }, [expert.userId])

  const counts = tabCounts(skills ?? [])
  const openCount = questions?.length ?? 0

  // The tab title counts the open questions while the dashboard is open (#134).
  useEffect(() => {
    const before = document.title
    return () => {
      document.title = before
    }
  }, [])
  useEffect(() => {
    document.title = dashboardTitle(openCount)
  }, [openCount])

  return (
    <div className="xd">
      <header className="xd-header">
        <HeaderBrand />
        <nav className="xd-nav" aria-label="Pages">
          <a className="xd-navpill xd-on" href="#expert" aria-current="page">
            My skills
          </a>
          <button type="button" className="xd-navpill" onClick={() => document.getElementById(QUESTIONS_ID)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            Questions
            {openCount > 0 && <span className="xd-count">{openCount}</span>}
          </button>
          <a className="xd-navpill" href={SKILLS_HASH}>
            Skills library
          </a>
        </nav>
        <div className="xd-header-actions">
          <a className="xd-btn xd-primary" href={NEW_SKILL_HASH}>
            + Create a skill
          </a>
          <span className="xd-who">
            {expert.name} <span className="xd-vb" aria-label="verified expert">✓</span>
            <button type="button" className="xd-btn xd-small" onClick={onSignOut}>
              Sign out
            </button>
          </span>
        </div>
      </header>

      <main className="xd-wrap">
        <section className="xd-hero">
          <div>
            <p className="xd-lbl">EXPERT DASHBOARD</p>
            <h1>Welcome back, {expert.name}.</h1>
            <p className="xd-muted xd-sub">Your skills, and the learners who need you right now.</p>
          </div>
          <dl className="xd-panel xd-stats">
            <Stat value={skills ? counts.published : null} label="Published skills" />
            <Stat value={skills ? counts.drafts : null} label={counts.drafts === 1 ? 'Draft' : 'Drafts'} />
            <Stat value={helped} label="Learners helped" />
            <Stat value={questions ? openCount : null} label="Open questions" gold />
          </dl>
        </section>
        {error && <p className="xd-error">{error}</p>}

        <div className="xd-columns">
          <YourSkills skills={skills} failed={skillsFailed} expert={expert} onChange={setSkills} />
          <aside className="xd-side">
            <OpenQuestions
              questions={questions}
              failed={questionsFailed}
              expert={expert}
              focusId={questionId}
              notifications={notifications}
              onNotifications={() => askForNotifications().then(setNotifications, (e) => console.warn('Could not ask for notifications', e))}
              onAnswered={() => setAnsweredCount((n) => n + 1)}
            />
            <BadgeKey />
          </aside>
        </div>
      </main>
    </div>
  )
}

function Stat({ value, label, gold = false }: { value: number | null; label: string; gold?: boolean }) {
  return (
    <div className="xd-stat">
      <dt>{label}</dt>
      <dd className={gold ? 'xd-gold' : undefined}>{value ?? '·'}</dd>
    </div>
  )
}

const TABS: { tab: SkillsTab; label: string }[] = [
  { tab: 'all', label: 'All' },
  { tab: 'published', label: 'Published' },
  { tab: 'drafts', label: 'Drafts' },
]

// Your skills (#52, #105): All, Published and Drafts, each skill a card with Publish or
// Unpublish, and a last card to create a skill.
function YourSkills({
  skills,
  failed,
  expert,
  onChange,
}: {
  skills: SkillSummary[] | null
  failed: boolean
  expert: Expert
  onChange: (update: (current: SkillSummary[] | null) => SkillSummary[] | null) => void
}) {
  const [tab, setTab] = useState<SkillsTab>('all')
  const [changing, setChanging] = useState<string | null>(null)
  const [error, setError] = useState<{ skillId: string; text: string } | null>(null)
  const counts = tabCounts(skills ?? [])

  async function change(skill: SkillSummary) {
    const published = !skill.published
    setChanging(skill.id)
    setError(null)
    try {
      await setSkillPublished(skill.id, published, expert.name)
      onChange((current) => current?.map((s) => (s.id === skill.id ? { ...s, published } : s)) ?? current)
    } catch (e) {
      console.error('Could not change whether the skill is published', e)
      setError({
        skillId: skill.id,
        text: published ? 'Could not publish this skill. Please try again.' : 'Could not unpublish this skill. Please try again.',
      })
    } finally {
      setChanging(null)
    }
  }

  return (
    <section className="xd-skills" aria-labelledby="xd-skills-heading">
      <div className="xd-skills-head">
        <h2 id="xd-skills-heading">Your skills</h2>
        <div className="xd-tabs" role="group" aria-label="Show">
          {TABS.map(({ tab: t, label }) => (
            <button key={t} type="button" className={`xd-tab${tab === t ? ' xd-on' : ''}`} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {label} {skills ? counts[t] : ''}
            </button>
          ))}
        </div>
      </div>
      {failed && <p className="xd-error">Could not load your skills. Reload the page to try again.</p>}
      {!failed && skills === null && <p className="xd-muted">Loading your skills</p>}
      {skills && (
        <ul className="xd-grid">
          {skillsInTab(skills, tab).map((skill) => (
            <li key={skill.id} className="xd-card">
              <a
                className="xd-cover"
                href={coachHash(skill.id)}
                aria-label={`Open ${skill.title}`}
                // A drafted catalog skill (Nov 29) keeps its card's photo.
                style={catalogImage(skill.id) ? { backgroundImage: `url(/landing/${catalogImage(skill.id)})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
              >
                {!catalogImage(skill.id) && <img src="/brand/surtrix-mark-white-512.webp" alt="" width={56} height={56} />}
                <span className={`xd-status ${skill.published ? 'xd-pub' : 'xd-draft'}`}>{skill.published ? 'PUBLISHED' : 'DRAFT'}</span>
                {DRAFTED_SKILL_IDS.has(skill.id) && <span className="xd-status xd-drafted">AI DRAFTED</span>}
              </a>
              <div className="xd-cbody">
                {tradeLine(skill.trade, skill.level) && <p className="xd-meta">{tradeLine(skill.trade, skill.level)}</p>}
                <h3>{skill.title}</h3>
                {skill.description && <p className="xd-desc">{skill.description}</p>}
                <SafetyBadges badges={skill.badges} max={CARD_BADGES} className="xd-card-badges" />
                <p className="xd-row">
                  <span>{stepsLine(skill.stepCount, skill.minutes)}</span>
                  {!skill.published && <span>Not published</span>}
                </p>
                <div className="xd-btns">
                  <a className="xd-btn" href={editSkillHash(skill.id)}>
                    Edit
                  </a>
                  <button
                    type="button"
                    className={`xd-btn${skill.published ? '' : ' xd-primary'}`}
                    onClick={() => change(skill)}
                    disabled={changing !== null}
                  >
                    {changing === skill.id ? 'Saving' : skill.published ? 'Unpublish' : 'Publish'}
                  </button>
                </div>
                {error?.skillId === skill.id && <p className="xd-error">{error.text}</p>}
              </div>
            </li>
          ))}
          <li className="xd-card xd-create">
            <a href={NEW_SKILL_HASH}>
              <span className="xd-plus" aria-hidden="true">
                +
              </span>
              Create a skill
              <span className="xd-muted">Add a manual, photos, a video, a YouTube link or a voice note. AI drafts the steps.</span>
            </a>
          </li>
        </ul>
      )}
    </section>
  )
}

// Open questions: every open question, oldest first, as compact cards; Answer opens the answer
// panel. A question this page saw that is answered (here, from an email link or by another
// expert) stays as a card saying who answered it, and a link to an answered question shows
// that answer instead of an answer box, so a question is never answered twice.
type Answered = { question: OpenQuestion; reply: AnsweredReply }

function OpenQuestions({
  questions,
  failed,
  expert,
  focusId,
  notifications,
  onNotifications,
  onAnswered,
}: {
  questions: OpenQuestion[] | null
  failed: boolean
  expert: Expert
  // The question a link or notification opened (#129, #134).
  focusId?: string
  notifications: NotificationsState
  onNotifications: () => void
  onAnswered: () => void
}) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])

  // The question in the answer panel, and a photo shown full size.
  const [panelId, setPanelId] = useState<string | null>(focusId ?? null)
  useEffect(() => {
    if (focusId) setPanelId(focusId)
  }, [focusId])
  const [popup, setPopup] = useState<{ src: string; alt: string } | null>(null)
  // What the expert typed, per question, so closing the panel keeps it.
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  // Questions answered since this page saw them, with who answered.
  const [answered, setAnswered] = useState<Record<string, Answered>>({})
  // A question a link named that is not open: being read, not found, or the read failed.
  const [looking, setLooking] = useState<Record<string, 'reading' | 'missing' | 'failed'>>({})
  // Every open question this page listed, so the panel keeps its question while a reply is
  // sending (the question leaves the open list at once) until the server says who answered.
  const seen = useRef<Map<string, OpenQuestion>>(new Map())
  const onScreen = useRef(true)
  useEffect(() => {
    onScreen.current = true
    return () => {
      onScreen.current = false
    }
  }, [])

  // Reads a question that is not open (any more). Its reply can lag a moment behind its leaving
  // the list, so a question still open is read again a few times.
  function lookUp(id: string, tries = 4) {
    readQuestion(id).then(
      (found) => {
        if (!onScreen.current) return
        if (found?.reply) {
          const { question, reply } = found
          setAnswered((current) => ({ ...current, [id]: { question, reply } }))
          setLooking((current) => withoutKey(current, id))
        } else if (found && tries > 1) setTimeout(() => lookUp(id, tries - 1), 1500)
        else if (!found) setLooking((current) => ({ ...current, [id]: 'missing' }))
        else setLooking((current) => withoutKey(current, id))
      },
      (e) => {
        console.error('Could not read the question', e)
        if (onScreen.current) setLooking((current) => ({ ...current, [id]: 'failed' }))
      },
    )
  }

  // A question that leaves the open list was answered: show by whom.
  const lastOpen = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!questions) return
    const open = new Set(questions.map((q) => q.id))
    for (const q of questions) seen.current.set(q.id, q)
    for (const id of lastOpen.current) if (!open.has(id)) lookUp(id)
    lastOpen.current = open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questions])

  // A link to a question that is not open: read it, to show who answered it.
  useEffect(() => {
    if (!focusId || questions === null || questions.some((q) => q.id === focusId) || answered[focusId] || looking[focusId]) return
    setLooking((current) => ({ ...current, [focusId]: 'reading' }))
    lookUp(focusId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, questions])

  const open = questions ?? []
  const openIds = new Set(open.map((q) => q.id))
  const cards = [
    ...open.map((question) => ({ question, answer: null as Answered | null })),
    ...Object.values(answered)
      .filter((a) => !openIds.has(a.question.id))
      .map((a) => ({ question: a.question, answer: a })),
  ].sort((a, b) => (a.question.createdAt?.getTime() ?? 0) - (b.question.createdAt?.getTime() ?? 0))

  const lastSeen = panelId ? seen.current.get(panelId) : undefined
  const inPanel = panelId ? (cards.find((c) => c.question.id === panelId) ?? (lastSeen ? { question: lastSeen, answer: null } : null)) : null
  const closePanel = useCallback(() => setPanelId(null), [])

  return (
    <section id={QUESTIONS_ID} className="xd-panel xd-questions" aria-labelledby="xd-questions-heading">
      <div className="xd-questions-head">
        <h2 id="xd-questions-heading">Open questions</h2>
        <span className="xd-live">
          <i aria-hidden="true" /> LIVE
        </span>
      </div>
      {notifications === 'default' && (
        <button type="button" className="xd-btn xd-small xd-notify" onClick={onNotifications}>
          Turn on notifications
        </button>
      )}
      {notifications === 'denied' && <p className="xd-muted xd-small-text">Notifications are blocked for Surtrix Tech in this browser's settings.</p>}
      {notifications === 'unsupported' && <p className="xd-muted xd-small-text">This browser can not show notifications. Keep this tab open to see new questions.</p>}
      <p className="xd-muted xd-small-text">Learners see your answer straight away. It is saved to the skill, so the next learner gets it even offline.</p>
      {failed && <p className="xd-error">Could not load the questions. Reload the page to try again.</p>}
      {!failed && questions === null && <p className="xd-muted">Loading questions</p>}
      {!failed && questions !== null && open.length === 0 && <p className="xd-muted">No open questions.</p>}
      <ul className="xd-qlist">
        {cards.map(({ question, answer }) => (
          <QuestionCard
            key={question.id}
            question={question}
            answer={answer}
            now={now}
            focused={question.id === panelId}
            onOpen={() => setPanelId(question.id)}
            onPhoto={() => setPopup({ src: question.frameUrl, alt: "The learner's bench photo" })}
          />
        ))}
      </ul>
      {panelId && (
        <AnswerPanel
          key={panelId}
          card={inPanel}
          lookup={looking[panelId] ?? null}
          expert={expert}
          now={now}
          draft={drafts[panelId] ?? ''}
          onDraft={(text) => setDrafts((current) => ({ ...current, [panelId]: text }))}
          popupOpen={popup !== null}
          onPhoto={(src, alt) => setPopup({ src, alt })}
          onClose={closePanel}
          onSent={(question, reply) => {
            setAnswered((current) => ({ ...current, [question.id]: { question, reply } }))
            setDrafts((current) => withoutKey(current, question.id))
            onAnswered()
          }}
          onRefused={(question) => lookUp(question.id)}
        />
      )}
      {popup && <PhotoPopup src={popup.src} alt={popup.alt} onClose={() => setPopup(null)} />}
    </section>
  )
}

// A JPEG's bytes as a data URL, which stays valid after the panel closes.
function jpegDataUrl(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `data:image/jpeg;base64,${btoa(binary)}`
}

function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  if (!(key in record)) return record
  const next = { ...record }
  delete next[key]
  return next
}

// One compact card: the photo (click for full size), skill and step, the question in at most two
// lines, who asked and when, and Answer; or, once answered, who answered it and View.
function QuestionCard({
  question,
  answer,
  now,
  focused,
  onOpen,
  onPhoto,
}: {
  question: OpenQuestion
  answer: Answered | null
  now: Date
  focused: boolean
  onOpen: () => void
  onPhoto: () => void
}) {
  const card = useRef<HTMLLIElement>(null)
  // Opened from a link or a notification, also once the page is already open.
  useEffect(() => {
    if (focused) card.current?.scrollIntoView({ block: 'nearest' })
  }, [focused])
  return (
    <li className={`xd-q${focused ? ' xd-q-focused' : ''}${answer ? ' xd-q-done' : ''}`} ref={card}>
      {question.frameUrl ? (
        <button type="button" className="xd-thumb-btn" onClick={onPhoto} aria-label="Show the bench photo full size">
          <img className="xd-thumb" src={question.frameUrl} alt="" />
        </button>
      ) : (
        <span className="xd-thumb" aria-hidden="true" />
      )}
      <div className="xd-q-body">
        <p className="xd-lbl xd-q-label">
          {question.origin === 'judge' ? 'AUTO ASKED BY AI' : 'ASKED BY LEARNER'}
          {question.createdAt && ` · ${timeAgo(question.createdAt, now)}`}
        </p>
        <p className="xd-q-step">
          {question.skillTitle} · Step {question.stepNumber}
        </p>
        <p className="xd-q-text xd-clamp">“{shownQuestion(question.question)}”</p>
        {answer && <p className="xd-q-answered">✓ {answeredLine(answer.reply.expertName, answer.reply.answeredAt, now)}</p>}
        <button type="button" className={`xd-btn xd-small${answer ? '' : ' xd-primary'}`} onClick={onOpen}>
          {answer ? 'View' : 'Answer'}
        </button>
      </div>
    </li>
  )
}

// The answer panel: a side panel on a computer, the whole screen on a phone. The large photo
// (tap for full size), the question, what the AI said and the step (both folded), then the
// answer box, Add a photo and Send; or, once answered anywhere, who answered and what.
function AnswerPanel({
  card,
  lookup,
  expert,
  now,
  draft,
  onDraft,
  popupOpen,
  onPhoto,
  onClose,
  onSent,
  onRefused,
}: {
  card: { question: OpenQuestion; answer: Answered | null } | null
  // A linked question that is not open: still being read, not found, or the read failed.
  lookup: 'reading' | 'missing' | 'failed' | null
  expert: Expert
  now: Date
  draft: string
  onDraft: (text: string) => void
  // The full size photo is on top: Esc closes that first.
  popupOpen: boolean
  onPhoto: (src: string, alt: string) => void
  onClose: () => void
  onSent: (question: OpenQuestion, reply: AnsweredReply) => void
  // The server refused the reply: someone answered first, so read who.
  onRefused: (question: OpenQuestion) => void
}) {
  const [photo, setPhoto] = useState<{ bytes: Uint8Array; url: string } | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeRef.current?.focus()
  }, [])
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.url)
    },
    [photo],
  )
  // The page behind stays still while the panel is open.
  useEffect(() => {
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = before
    }
  }, [])
  // While a reply is sending the panel stays, so its result is never missed.
  const close = useCallback(() => {
    if (!sending) onClose()
  }, [sending, onClose])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !popupOpen) close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [popupOpen, close])

  async function pickPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setPreparing(true)
    setError(null)
    try {
      const bytes = await shrinkPhoto(file, REPLY_PHOTO_MAX_BYTES)
      setPhoto({ bytes, url: URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' })) })
    } catch (e) {
      console.error('Could not use the photo', e)
      setError('Could not use this photo. Try another one.')
    } finally {
      setPreparing(false)
    }
  }

  const question = card?.question ?? null
  const answer = card?.answer ?? null

  async function send() {
    if (!question || answer || replyProblem(draft)) return
    setSending(true)
    setError(null)
    try {
      await replyToQuestion(question, draft, expert, photo?.bytes)
      onSent(question, { text: draft.trim(), expertName: expert.name, answeredAt: new Date(), ...(photo ? { photoUrl: jpegDataUrl(photo.bytes) } : {}) })
    } catch (e) {
      console.error('Could not send the reply', e)
      if (e instanceof AlreadyAnsweredError) onRefused(question)
      setError(
        e instanceof AlreadyAnsweredError
          ? 'This question was already answered. Your reply was not sent.'
          : 'Could not send your reply. Please try again.',
      )
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <div className="xd-sheet-back" onClick={close} aria-hidden="true" />
      <aside className="xd-sheet" role="dialog" aria-modal="true" aria-labelledby="xd-sheet-heading">
        <div className="xd-sheet-head">
          <p className="xd-lbl" id="xd-sheet-heading">
            {question ? (question.origin === 'judge' ? 'AUTO ASKED BY AI' : 'ASKED BY LEARNER') : 'QUESTION'}
            {question?.createdAt && ` · ${timeAgo(question.createdAt, now)}`}
          </p>
          <button type="button" className="xd-btn xd-small xd-sheet-x" onClick={close} ref={closeRef} aria-label="Close the answer panel" disabled={sending}>
            ✕
          </button>
        </div>
        {!question && (lookup === 'reading' || lookup === null) && <p className="xd-muted">Loading the question</p>}
        {!question && lookup === 'missing' && <p className="xd-muted">That question could not be found.</p>}
        {!question && lookup === 'failed' && <p className="xd-error">Could not load this question. Check your connection, then open it again.</p>}
        {question && (
          <div className="xd-sheet-body">
            {question.frameUrl && (
              <button
                type="button"
                className="xd-sheet-photo"
                onClick={() => onPhoto(question.frameUrl, "The learner's bench photo")}
                aria-label="Show the bench photo full size"
              >
                <img src={question.frameUrl} alt="The learner's bench photo" />
              </button>
            )}
            <p className="xd-q-step">
              {question.skillTitle} · Step {question.stepNumber}
            </p>
            <p className="xd-sheet-question">“{shownQuestion(question.question)}”</p>
            {question.judgeSaid !== null && (
              <details className="xd-fold">
                <summary>What the AI said</summary>
                <p>{question.judgeSaid}</p>
              </details>
            )}
            <details className="xd-fold">
              <summary>
                Step {question.stepNumber}: {question.stepTitle}
              </summary>
              <p>{question.stepInstruction}</p>
            </details>
            {answer ? (
              <div className="xd-answered">
                <p className="xd-q-answered">✓ {answeredLine(answer.reply.expertName, answer.reply.answeredAt, now)}</p>
                <p>{answer.reply.text}</p>
                {answer.reply.photoUrl && (
                  <button type="button" className="xd-sheet-photo xd-small-photo" onClick={() => onPhoto(answer.reply.photoUrl!, "The expert's photo")} aria-label="Show the expert's photo full size">
                    <img src={answer.reply.photoUrl} alt="The expert's photo" />
                  </button>
                )}
                {draft.trim() !== '' && <p className="xd-muted xd-small-text">Your reply was not sent.</p>}
              </div>
            ) : (
              <div className="xd-answer">
                <label className="xd-field-label">
                  Your answer
                  <textarea
                    className="xd-field"
                    rows={5}
                    maxLength={REPLY_MAX_LENGTH}
                    value={draft}
                    onChange={(e) => onDraft(e.target.value)}
                    disabled={sending}
                  />
                </label>
                <input ref={fileRef} type="file" accept="image/*" className="xd-hidden" onChange={pickPhoto} tabIndex={-1} aria-hidden="true" />
                {photo ? (
                  <div className="xd-photo">
                    <img src={photo.url} alt="Your photo for this answer" />
                    <button type="button" className="xd-x" aria-label="Remove the photo" onClick={() => setPhoto(null)} disabled={sending}>
                      ✕
                    </button>
                  </div>
                ) : (
                  <button type="button" className="xd-btn xd-gold" onClick={() => fileRef.current?.click()} disabled={sending || preparing}>
                    {preparing ? 'Getting the photo ready' : 'Add a photo'}
                  </button>
                )}
                <button type="button" className="xd-btn xd-primary" onClick={send} disabled={sending || preparing || replyProblem(draft) !== null}>
                  {sending ? 'Sending' : 'Send'}
                </button>
                {error && <p className="xd-error">{error}</p>}
              </div>
            )}
          </div>
        )}
      </aside>
    </>
  )
}

// A photo at full size over the page. ✕, Esc or a click outside the photo closes it.
function PhotoPopup({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeRef.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  return (
    <div className="xd-popup" role="dialog" aria-modal="true" aria-label={alt} onClick={onClose}>
      <img src={src} alt={alt} onClick={(e) => e.stopPropagation()} />
      <button type="button" className="xd-popup-x" onClick={onClose} ref={closeRef} aria-label="Close the photo">
        ✕
      </button>
    </div>
  )
}

// The safety badge key (#104, #105): every badge, blue to wear, yellow to watch out for.
function BadgeKey() {
  return (
    <section className="xd-panel xd-key" aria-labelledby="xd-key-heading">
      <h2 id="xd-key-heading" className="xd-lbl">
        SAFETY BADGES
      </h2>
      <p className="xd-muted xd-small-text">Blue means wear it. Yellow means watch out. They show on every skill card and before the step that needs them.</p>
      <SafetyBadges badges={Object.keys(BADGES) as BadgeId[]} />
    </section>
  )
}
