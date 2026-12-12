// The Skills page (#83): `#skills` (All skills) and `#skills/mine` (My skills). All skills
// shows the pinned LED card (the demo skill, for judges), the skills experts published
// (#52, read from Firestore) and the 44 example skills from the skills catalog, with
// search and trade chips. My skills shows the learner's own saved skills.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import SafetyBadges from './SafetyBadges.tsx'
import { CARD_BADGES } from './safety.ts'
import { AccountPill, useAccount } from './Account.tsx'
import MySkills from './MySkills.tsx'
import TradeChips from './TradeChips.tsx'
import { CATALOG_SKILL_IDS, catalogSkills, exampleSkills, pinnedSkill, quickSkills, type CatalogSkill } from './skillCatalog.ts'
import { listPublishedSkills } from './skills.ts'
import { coachHash, DO_SOMETHING_NEW_HASH, HOW_IT_WORKS_HASH, MY_SKILLS_HASH, SKILLS_HASH, type SkillsTab } from './screenAddress.ts'
import {
  ALL_TRADES,
  allSkillsShown,
  cardTag,
  exampleLine,
  PLACEHOLDER_NOTE,
  skillMatches,
  stepsAndTime,
  stepsText,
  tradeChips,
  type PublishedSkill,
} from './skillsPage.ts'
import Wordmark from './Wordmark.tsx'
import './SkillsPage.css'


function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function SkillsPage({ tab }: { tab: SkillsTab }) {
  // Kept while switching tabs, so All skills comes back as it was (settled n).
  const [search, setSearch] = useState('')
  const [trade, setTrade] = useState(ALL_TRADES)
  const [published, setPublished] = useState<PublishedSkill[]>([])
  const resultsRef = useRef<HTMLElement>(null)
  // A drafted skill shows as its catalog card, not again under From experts.
  const shown = allSkillsShown(
    published.filter((s) => !CATALOG_SKILL_IDS.has(s.id)),
    // The four home skills lead All skills too (#158).
    catalogSkills,
    search,
    trade,
  )
  // Published skills add their trades to the chips (#106).
  const chips = tradeChips([...exampleSkills, ...quickSkills, ...published])
  const pinnedShown = skillMatches(pinnedSkill, search, trade)
  // The four home skills (Nov 29) sit next to the LED demo; Do something new leads the row
  // while nothing is searched or picked.
  const quickShown = quickSkills.filter((s) => skillMatches(s, search, trade))
  const doNewShown = search.trim() === '' && trade === ALL_TRADES
  const pinnedRow = pinnedShown || quickShown.length > 0 || doNewShown
  const account = useAccount()

  // A failed read leaves From experts empty; the rest of the page still shows.
  useEffect(() => {
    let onScreen = true
    listPublishedSkills().then(
      (skills) => onScreen && setPublished(skills),
      (e) => console.error('Loading the published skills failed', e),
    )
    return () => {
      onScreen = false
    }
  }, [])

  // Search and Enter apply the search and bring the results into view (settled h).
  function applySearch(event: FormEvent) {
    event.preventDefault()
    resultsRef.current?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' })
  }

  return (
    <main className="skills-page">
      <header className="skills-header">
        <a href="#" className="skills-home" aria-label="Surtrix Tech home">
          <Wordmark white />
        </a>
        <nav className="skills-nav" aria-label="Pages">
          <a href={SKILLS_HASH} className="skills-navpill skills-navpill-on" aria-current="page">
            Skills
          </a>
          <a href={HOW_IT_WORKS_HASH} className="skills-navpill">
            How it works
          </a>
        </nav>
        <div className="skills-header-actions">
          <a href={DO_SOMETHING_NEW_HASH} className="skills-btn">
            Do something new
          </a>
          <a href="#new-skill" className="skills-btn skills-btn-gold">
            Create a skill
          </a>
          <a href="#expert" className="skills-btn">
            I am an expert
          </a>
          <AccountPill pillClassName="skills-btn" />
        </div>
      </header>

      <div className="skills-wrap">
        <div className="skills-intro">
          <div>
            <h1>What do you want to work on today?</h1>
            <p>Pick a skill. Surtrix Tech watches each step with you.</p>
          </div>
          <nav className="skills-tabs" aria-label="Skills">
            <a href={SKILLS_HASH} className="skills-tab" aria-current={tab === 'all' ? 'page' : undefined}>
              All skills
            </a>
            <a href={MY_SKILLS_HASH} className="skills-tab" aria-current={tab === 'mine' ? 'page' : undefined}>
              My skills
            </a>
          </nav>
        </div>

        {tab === 'mine' ? (
          // Loaded once the account is known, and again for another account (#116); a link
          // keeps the same user and list.
          account.state === 'checking' ? null : <MySkills key={account.state === 'google' ? account.userId : account.state} />
        ) : (
          <>
            <form className="skills-search" role="search" onSubmit={applySearch}>
              <label htmlFor="skills-search" className="skills-visually-hidden">
                Search skills
              </label>
              <input
                id="skills-search"
                type="search"
                placeholder="Search skills, trades or experts"
                autoComplete="off"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button type="submit" className="skills-btn">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <span className="skills-search-label">Search</span>
              </button>
            </form>

            <TradeChips trades={chips.filter((c) => c !== ALL_TRADES)} picked={trade} onPick={setTrade} />

            {pinnedRow && (
              <section className="skills-pinned" aria-label="Quick to test">
                <p className="skills-pinlabel">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 17v5" />
                    <path d="M9 3h6l-1 6 3 3H7l3-3z" />
                  </svg>
                  QUICK TO TEST · PICKED FOR HACKATHON JUDGES
                </p>
                <div className="skills-grid">
                  {doNewShown && <DoSomethingNewCard />}
                  {pinnedShown && <LiveCard />}
                  {quickShown.map((s) => (
                    <QuickCard key={s.skillId} skill={s} />
                  ))}
                </div>
              </section>
            )}

            {shown.published.length > 0 && (
              <section className="skills-pinned" aria-label="From experts">
                <p className="skills-pinlabel">FROM EXPERTS</p>
                <div className="skills-grid">
                  {shown.published.map((skill) => (
                    <PublishedCard key={skill.id} skill={skill} />
                  ))}
                </div>
              </section>
            )}

            <section className="skills-results" ref={resultsRef} aria-labelledby="skills-all-heading">
              <div className="skills-results-head">
                <h2 id="skills-all-heading">All skills</h2>
                <p className="skills-count">
                  <span>{shown.count}</span>
                  <span className="skills-note">{PLACEHOLDER_NOTE}</span>
                </p>
              </div>
              <div className="skills-grid">
                {shown.examples.map((skill) =>
                  skill.href ? <QuickCard key={skill.image} skill={{ ...skill, href: skill.href }} /> : <ExampleCard key={skill.image} skill={skill} />,
                )}
                {/* Only when nothing matches at all: a shown pinned card is a match. */}
                {shown.examples.length === 0 && shown.published.length === 0 && !pinnedShown && quickShown.length === 0 && (
                  <p className="skills-empty">
                    No skills match. Try another word or trade, or <a href="#new-skill">create a skill</a>.
                  </p>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  )
}

function Verified() {
  return (
    <span className="skills-vb" title="Verified expert">
      ✓<span className="skills-visually-hidden"> verified expert</span>
    </span>
  )
}

// The one live skill: the whole card opens the demo (settled g).
function LiveCard() {
  const s = pinnedSkill
  return (
    <a className="skills-card skills-card-live" href={s.href}>
      <div className="skills-cover" style={{ backgroundImage: `url(/landing/${s.image})` }}>
        <span className="skills-live">LIVE DEMO</span>
      </div>
      <div className="skills-cbody">
        <p className="skills-meta">
          {s.trade} · {s.level}
        </p>
        <h3>{s.title}</h3>
        <p className="skills-desc">{s.description}</p>
        <SafetyBadges badges={s.badges} max={CARD_BADGES} className="skills-badges" />
        <p className="skills-by">
          By {s.expert} <Verified />
        </p>
        <span className="skills-steps">{stepsAndTime(s)}</span>
        <span className="skills-start">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 4.5v15l13-7.5z" />
          </svg>
          Start
        </span>
      </div>
    </a>
  )
}

// Do something new (Nov 29): the first card of the pinned row.
function DoSomethingNewCard() {
  return (
    <a className="skills-card skills-card-live" href={DO_SOMETHING_NEW_HASH}>
      <div className="skills-cover skills-cover-expert">
        <img src="/brand/surtrix-mark-white-512.webp" alt="" width={64} height={64} />
        <span className="skills-live">NEW</span>
      </div>
      <div className="skills-cbody">
        <p className="skills-meta">Anything hands on</p>
        <h3>Do something new</h3>
        <p className="skills-desc">Type or say what you want to do. Gemini drafts the steps and the coach guides you.</p>
        <p className="skills-by">Drafted by AI for you</p>
        <span className="skills-start">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 4.5v15l13-7.5z" />
          </svg>
          Start
        </span>
      </div>
    </a>
  )
}

// A home skill pinned for judges (Nov 29), verified by Tino: the whole card opens it.
function QuickCard({ skill }: { skill: CatalogSkill & { href: string } }) {
  return (
    <a className="skills-card skills-card-live" href={skill.href}>
      <div className="skills-cover" style={{ backgroundImage: `url(/landing/${skill.image})` }}>
        <span className="skills-tag">{cardTag(skill)}</span>
      </div>
      <div className="skills-cbody">
        <p className="skills-meta">
          {skill.trade} · {skill.level}
        </p>
        <h3>{skill.title}</h3>
        <p className="skills-desc">{skill.description}</p>
        <SafetyBadges badges={skill.badges} max={CARD_BADGES} className="skills-badges" />
        <p className="skills-by">
          By {skill.expert} <Verified />
        </p>
        <span className="skills-steps">{stepsAndTime(skill)}</span>
        <span className="skills-start">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 4.5v15l13-7.5z" />
          </svg>
          Start
        </span>
      </div>
    </a>
  )
}

// A skill an expert published (#52): a plain navy cover with the Surtrix X mark, and the
// whole card opens its Workspace.
function PublishedCard({ skill }: { skill: PublishedSkill }) {
  return (
    <a className="skills-card" href={coachHash(skill.id)}>
      <div className="skills-cover skills-cover-expert">
        <img src="/brand/surtrix-mark-white-512.webp" alt="" width={64} height={64} />
        <span className="skills-tag">✓ VERIFIED</span>
      </div>
      <div className="skills-cbody">
        {(skill.trade || skill.level) && <p className="skills-meta">{[skill.trade, skill.level].filter(Boolean).join(' · ')}</p>}
        <h3>{skill.title}</h3>
        {skill.description && <p className="skills-desc">{skill.description}</p>}
        <SafetyBadges badges={skill.badges} max={CARD_BADGES} className="skills-badges" />
        <p className="skills-by">
          By {skill.expertName} <Verified />
        </p>
        <span className="skills-steps">{stepsText(skill.stepCount)}</span>
        <span className="skills-start">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 4.5v15l13-7.5z" />
          </svg>
          Start
        </span>
      </div>
    </a>
  )
}

// A catalog card. A drafted skill (Nov 29) opens its Workspace and has Start, with no verified
// tick; an example skill is display only, no buttons and no link (settled g).
function ExampleCard({ skill }: { skill: CatalogSkill }) {
  if (skill.skillId) {
    return (
      <a className="skills-card" href={coachHash(skill.skillId)}>
        <div className="skills-cover" style={{ backgroundImage: `url(/landing/${skill.image})` }}>
          <span className="skills-tag">{cardTag(skill)}</span>
        </div>
        <div className="skills-cbody">
          <p className="skills-meta">
            {skill.trade} · {skill.level}
          </p>
          <h3>{skill.title}</h3>
          <p className="skills-desc">{skill.description}</p>
          <SafetyBadges badges={skill.badges} max={CARD_BADGES} className="skills-badges" />
          <p className="skills-by">For {skill.expert}</p>
          <span className="skills-steps">{stepsAndTime(skill)}</span>
          <p className="skills-example">{exampleLine(skill)}</p>
          <span className="skills-start">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7 4.5v15l13-7.5z" />
            </svg>
            Start
          </span>
        </div>
      </a>
    )
  }
  return (
    <article className="skills-card">
      <div className="skills-cover" style={{ backgroundImage: `url(/landing/${skill.image})` }}>
        <span className="skills-tag">{cardTag(skill)}</span>
      </div>
      <div className="skills-cbody">
        <p className="skills-meta">
          {skill.trade} · {skill.level}
        </p>
        <h3>{skill.title}</h3>
        <p className="skills-desc">{skill.description}</p>
        <SafetyBadges badges={skill.badges} max={CARD_BADGES} className="skills-badges" />
        <p className="skills-by">By {skill.expert}</p>
        <span className="skills-steps">{stepsAndTime(skill)}</span>
        <p className="skills-example">{exampleLine(skill)}</p>
      </div>
    </article>
  )
}
