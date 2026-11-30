import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { AccountPill } from './Account.tsx'
import SafetyBadges from './SafetyBadges.tsx'
import { CARD_BADGES } from './safety.ts'
import './Landing.css'
import LandingFooter from './LandingFooter.tsx'
import { HERO_IMAGE, HERO_SMALL_IMAGE } from './landingImages.ts'
import { catalogSkills, type CatalogSkill } from './skillCatalog.ts'
import { cardTag, exampleLine, landingRows } from './skillsPage.ts'
import { coachHash, DO_SOMETHING_NEW_HASH, SKILLS_HASH } from './screenAddress.ts'
import Wordmark from './Wordmark.tsx'

// Home is the landing page (#51): the approved design rebuilt in the app's own React and
// CSS. The app routes by the address hash (screenAddress.ts), so the menu scrolls to its
// sections with scrollIntoView and never changes the address.
// section: opened at `#how-it-works` (#83), scrolled to How it works.
export default function Home({ section }: { section?: 'how' }) {
  const howRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (section === 'how') howRef.current?.scrollIntoView({ block: 'start' })
  }, [section])

  return (
    <main className="landing">
      <section className="landing-hero">
        <HeroPhoto />
        <header className="landing-header">
          <Wordmark white />
          <div className="landing-menu">
            <nav className="landing-nav" aria-label="Sections">
              <button type="button" onClick={() => scrollToSection(howRef)}>
                How it works
              </button>
              <a href={SKILLS_HASH}>Skills</a>
            </nav>
            <a className="landing-pill landing-pill-expert" href={DO_SOMETHING_NEW_HASH}>
              Do something new
            </a>
            <a className="landing-pill landing-pill-expert" href="#expert">
              I am an expert
            </a>
            <AccountPill pillClassName="landing-pill landing-pill-account" />
          </div>
        </header>
        <div className="landing-copy">
          <h1>
            An expert
            <br />
            over your shoulder.
          </h1>
          <p>
            Surtrix is a hybrid AI agent for hands-on work: it watches your bench, talks you through each step, warns you
            before you get hurt, and calls in a real expert when it isn&apos;t sure.
          </p>
          <div className="landing-actions">
            <a className="landing-pill landing-pill-yellow" href={SKILLS_HASH}>
              Try the demo
            </a>
            <a className="landing-pill landing-pill-outline" href={DO_SOMETHING_NEW_HASH}>
              Do something new
            </a>
            <a className="landing-pill landing-pill-outline" href="#new-skill">
              Create a skill
            </a>
          </div>
        </div>
      </section>

      <SkillsSection />
      <HowItWorks sectionRef={howRef} />
      <LandingFooter onHow={() => scrollToSection(howRef)} />
    </main>
  )
}

function scrollToSection(ref: RefObject<HTMLElement | null>) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ref.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
}

// The hero photo shows the real coach screen on the monitor. The frame keeps the photo's
// own shape, cropped like object-fit cover from the top center, so the REC dot and the
// smoke (placed in percent of the photo) stay on the monitor's REC label and the iron tip.
function HeroPhoto() {
  return (
    <div className="landing-photo">
      <div className="landing-photo-frame">
        {/* The browser picks by the photo's width on screen times the screen's density, so
            only small, low density screens get the small photo. */}
        <img
          src={`/landing/${HERO_IMAGE}`}
          srcSet={`/landing/${HERO_SMALL_IMAGE} 664w, /landing/${HERO_IMAGE} 1327w`}
          sizes="(max-width: 900px) 100vw, 1008px"
          alt="A student solders a circuit board under a desk lamp while Surtrix shows the current step"
        />
        <span className="landing-rec" aria-hidden="true" />
        <span className="landing-plume" aria-hidden="true">
          <b />
          <b />
          <b />
          <b />
        </span>
        <span className="landing-smoke" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      </div>
    </div>
  )
}

// The landing's Skills section (#83): two rows of every catalog skill, the four home skills
// first (#158), sliding slowly in opposite directions, and a button to the Skills page.
function SkillsSection() {
  const [top, bottom] = landingRows(catalogSkills)
  return (
    <section className="landing-skills">
      <div className="landing-glow" aria-hidden="true" />
      <div className="landing-section-head">
        <h2>
          Every procedure becomes a skill
          <br />
          <span className="landing-gradient">with an expert behind it.</span>
        </h2>
        <p>
          Skills from auto mechanics and electronics to cooking, home repair, crafts and lab science. A Surtrix expert answers
          your questions, and skills drafted with AI say so until the expert reviews them. Or create your own from any
          procedure.
        </p>
      </div>
      <Carousel skills={top} />
      <Carousel skills={bottom} reverse />
      <div className="landing-see-all">
        <a className="landing-pill landing-pill-outline" href={SKILLS_HASH}>
          See all {catalogSkills.length} skills
        </a>
      </div>
    </section>
  )
}

// Two copies of the cards side by side, sliding by one copy per loop, so the loop never
// shows a seam. The second copy is hidden from screen readers and, with reduced motion,
// from view. reverse: the row slides right.
function Carousel({ skills, reverse = false }: { skills: CatalogCard[]; reverse?: boolean }) {
  return (
    <div className="landing-marquee">
      <ul className={`landing-track${reverse ? ' landing-track-reverse' : ''}`}>
        {skills.map((skill) => (
          <SkillCard key={skill.image} skill={skill} />
        ))}
        {skills.map((skill) => (
          <SkillCard key={`copy-${skill.image}`} skill={skill} copy />
        ))}
      </ul>
    </div>
  )
}

// A catalog card with its link when it has one: a home skill verified by Tino (#158).
type CatalogCard = CatalogSkill & { href?: string }

// A catalog card. A drafted skill (Nov 29) has a Start pill and no verified tick; an example
// skill is display only, not a link (settled j).
function SkillCard({ skill, copy = false }: { skill: CatalogCard; copy?: boolean }) {
  return (
    <li className={copy ? 'landing-card-copy' : undefined} aria-hidden={copy || undefined}>
      <div className="landing-card">
        <div className="landing-card-photo" style={{ backgroundImage: `url(/landing/${skill.image})` }}>
          <div className="landing-card-top">
            <span className="landing-trade">
              <i aria-hidden="true" />
              {skill.trade}
            </span>
            <span className="landing-verified">{cardTag(skill)}</span>
          </div>
        </div>
        <div className="landing-card-body">
          <h3>{skill.title}</h3>
          <p>{skill.description}</p>
          <SafetyBadges badges={skill.badges} max={CARD_BADGES} className="landing-badges" />
          <span className="landing-ticks">
            <span className="landing-tick-line">{skill.aiDrafted ? 'For' : 'By'} {skill.expert}</span>
            <Tick>{skill.steps} steps</Tick>
          </span>
          <p className="landing-card-example">{exampleLine(skill)}</p>
          {skill.skillId && (
            <a className="landing-start" href={coachHash(skill.skillId)} tabIndex={copy ? -1 : undefined}>
              Start
            </a>
          )}
        </div>
      </div>
    </li>
  )
}

function Tick({ children }: { children: ReactNode }) {
  return (
    <span className="landing-tick-line">
      <span className="landing-tick" aria-hidden="true">
        ✓
      </span>
      {children}
    </span>
  )
}

const steps: { number: string; where: string; title: string; text: string; icon: ReactNode }[] = [
  {
    number: '01',
    where: 'YOU OR AN EXPERT',
    title: 'Pick or create a skill',
    text: 'Pick a skill, or make one from what you already have: documents, photos, a video, a YouTube link or a voice note. Surtrix drafts the steps, tools and safety badges, and you check them.',
    icon: (
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5" />
        <path d="M12 17v-6" />
        <path d="M9.5 13.5 12 11l2.5 2.5" />
      </>
    ),
  },
  {
    number: '02',
    where: 'SAFETY FIRST',
    title: 'It warns you first',
    text: 'Skills and steps carry safety badges, like safety glasses, gloves or electricity. The coach says them out loud before the step starts.',
    icon: (
      <>
        <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z" />
        <path d="M12 8.5v4" />
        <path d="M12 15.5h.01" />
      </>
    ),
  },
  {
    number: '03',
    where: 'ON DEVICE',
    title: 'It watches every step',
    text: "Point your camera at the work. Gemini Nano runs right on your device, follows each step and keeps working even offline. When it can't see the step's parts, it tells you what to show it.",
    icon: (
      <>
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
  },
  {
    number: '04',
    where: 'VOICE COACH',
    title: 'It talks you through it',
    text: 'Achird, a calm coach voice, reads each step, says what it sees and answers your questions out loud, so your eyes and hands stay on the work.',
    icon: (
      <>
        <path d="M11 5 6 9H3v6h3l5 4z" />
        <path d="M15.5 8.5a5 5 0 0 1 0 7" />
        <path d="M18.5 5.5a9 9 0 0 1 0 13" />
      </>
    ),
  },
  {
    number: '05',
    where: 'IN THE CLOUD',
    title: 'It checks before it matters',
    text: 'When you mark a step done, a stronger Gemini model in the cloud checks your work, like the wiring before you power on.',
    icon: (
      <>
        <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.25 4.25 0 0 1-.5 8.5z" />
        <path d="m9.5 13.5 2 2 3.5-3.5" />
      </>
    ),
  },
  {
    number: '06',
    where: 'REAL EXPERT',
    title: 'An expert steps in',
    text: 'When the AI is not sure, one tap sends a photo to a real expert. Their answer is saved, so the next learner gets it instantly, offline too.',
    icon: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
  },
]

function HowItWorks({ sectionRef }: { sectionRef: RefObject<HTMLElement | null> }) {
  return (
    <section className="landing-how" ref={sectionRef}>
      <div className="landing-section-head">
        <h2>How it works</h2>
        <p>Safety first, on device while you work, the cloud when it matters, and a real person when the AI is not sure.</p>
      </div>
      <ol className="landing-steps">
        {steps.map((step) => (
          <li key={step.number} className="landing-step">
            <div className="landing-step-head">
              <span className="landing-step-number">{step.number}</span>
              <span className="landing-where">{step.where}</span>
            </div>
            <div className="landing-step-icon">
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#F9D440"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {step.icon}
              </svg>
            </div>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </li>
        ))}
      </ol>
      <p className="landing-loop">
        <b>Every expert answer makes Surtrix smarter.</b> Saved answers come back on device, so help is there even with no
        signal.
      </p>
    </section>
  )
}
