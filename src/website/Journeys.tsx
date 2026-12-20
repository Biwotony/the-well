import plans from "../../content/public-journey-index.json";
import { track } from "../lib/analytics";
import { useState, type ReactNode } from "react";
import { ArrowLeftIcon, ArrowRightIcon, CheckCircledIcon, ChevronDownIcon, LightningBoltIcon } from "@radix-ui/react-icons";
import {
  type PublicChallenge,
  type PublicJourney,
  type PublicJourneyStep,
  type PublicStorySeries,
} from "../lib/public-content";
import { type WebsiteRoute, type Navigate, storyPath, RouteLink } from "./navigation";
import { editorialEmail, conversationSlugs } from "./content";
import { PublicContentEmptyState } from "./Discovery";

function FinishJourney() {
  const [done,setDone] = useState(false);
  return done ? <p role="status">Thank you for spending these days with us.</p> :
    <button className="primary-button mineral-button" onClick={()=>{setDone(true);track("journey_complete");}}>I’ve finished this journey</button>;
}

export function WebsiteJourney({ series, error, challenges, completedChallenges, journey, journeys, loading, onComplete, onNavigate, steps }: {
  series: PublicStorySeries[];
  error: string | null;
  challenges: PublicChallenge[];
  completedChallenges: Set<string>;
  journey: PublicJourney | undefined;
  journeys: PublicJourney[];
  loading: boolean;
  onComplete: (id: string) => void;
  onNavigate: (route: WebsiteRoute) => void;
  steps: PublicJourneyStep[] | undefined;
}) {
  if (!journey) {
    return (
      <main className="web-page web-container" data-testid="journey-screen">
        <header className="web-page-intro journey-intro">
          <div>
            <p className="kicker hero-kicker">Guided journeys</p>
            <h1>Where would you like to begin?</h1>
            <p>Choose a journey that speaks to what you’re living through. Each day offers a little time for reading, reflection and prayer.</p>
          </div>
          <JourneyLandscape />
        </header>
        {journeys.length ? (
          <section aria-label="All journeys" className="web-journey-library">
            {journeys.map(item => (
              <button type="button" key={item.id} onClick={() => onNavigate({ screen: "journey", journeySlug: item.slug })}>
                <span className="journey-meta kicker">{item.durationDays} days <ArrowRightIcon aria-hidden="true" /></span>
                <strong>{item.title}</strong>
                <span className="journey-summary">{item.summary}</span>
              </button>
            ))}
          </section>
        ) : error || loading ? <PublicContentEmptyState error={error} loading={loading} /> : null}
        <h2 className="journey-exercise-title">Finding the words to talk again</h2>
        <ListeningPractice series={series} onNavigate={onNavigate} />
      </main>
    );
  }

  const plan = plans.find(p=>p.slug===journey.slug && p.days===journey.durationDays);
  const firstChallenge = steps?.map((step) => challenges.find((item) => item.id === step.challengeId)).find(Boolean);

  const complete = Boolean(firstChallenge && completedChallenges.has(firstChallenge.id));

  return (
    <main className="web-page web-container" data-testid="journey-screen">
      <button className="web-back-button" onClick={() => onNavigate({ screen: "journey" })}><ArrowLeftIcon /> All journeys</button>
      <div className="journey-reader" key={journey.id}>
        <header className="web-page-intro journey-heading">
          <p className="kicker hero-kicker">{journey.durationDays}-day journey</p>
          <h1>{journey.title}</h1>
          <p>{journey.summary}</p>
          {firstChallenge && <>
            <button className="primary-button mineral-button" onClick={() => onNavigate({ screen: "practice", challengeSlug: firstChallenge.slug })}>Open the first practice <ArrowRightIcon /></button>
            <p className="web-session-note">Completed practices stay private for this visit and reset when you reload the page.</p>
          </>}
        </header>
        {steps?.length ? (
          <ol className="journey-days" aria-label="Daily readings">
            {steps.map((step, index) => {
              const original = series.find(item => item.id === step.storySeriesId || step.description.startsWith("Read " + item.title + "."));
              // Keep later editorial changes and fall back when a reading is retired.
              const pick = plan && plan.original === original?.slug && plan.readings[step.stepNumber-1];
              const reading = (pick && series.find(s=>s.slug===pick)) || original;
              const done = step.challengeId && completedChallenges.has(step.challengeId);
              return <li key={step.id}>
                <details open={index === 0}>
                  <summary>
                    <span className="journey-meta kicker">
                      Day {step.stepNumber}{step.opening && step.estimatedMinutes > 0 && ` · ${step.estimatedMinutes} min`}
                      {done && <CheckCircledIcon aria-label="Completed" />}
                    </span>
                    <span className="journey-day-title">{step.title.replace(/^Day\s+\d+\s*[:–—-]\s*/i, "")}</span>
                    <ChevronDownIcon className="journey-chevron" aria-hidden="true" />
                  </summary>
                  <div className="journey-reading">
                    {step.opening ? <p>{step.opening}</p> : <p>{step.description}</p>}
                    {reading && <RouteLink className="journey-reading-link" to={storyPath(reading)} navigate={onNavigate}>
                      <span className="kicker">Today’s story</span>
                      <span>{reading.title}</span><ArrowRightIcon aria-hidden="true" />
                    </RouteLink>}
                    {step.scriptureReference && <section><h2>{step.scriptureReference}</h2><p>{step.scriptureContext}</p></section>}
                    {step.conversation && <p>{step.conversation}</p>}
                    {!!step.reflectionQuestions?.length && <section className="journey-reflect">
                      <h2>For reflection</h2>
                      <ol>{step.reflectionQuestions.map((question,i) => <li key={i}>{question}</li>)}</ol>
                    </section>}
                    {step.practice && <section><h2>One small practice</h2><p>{step.practice}</p></section>}
                    {step.prayer && <section className="journey-prayer"><h2 className="kicker">A prayer</h2><p>{step.prayer}</p></section>}
                    {step.tomorrowInvitation && <p className="journey-next">{step.tomorrowInvitation}</p>}
                    {step.stepNumber===journey.durationDays && steps.length===journey.durationDays && <FinishJourney />}
                  </div>
                </details>
              </li>;
            })}
          </ol>
        ) : error ? <PublicContentEmptyState error={error} loading={false} /> :
          <p role="status">{steps ? "There are no readings available yet." : "Loading the journey steps…"}</p>}
      </div>
      {firstChallenge ? <section className="web-today-card"><div><p className="kicker moss">Suggested practice · {firstChallenge.estimatedMinutes} minutes</p><h2>{firstChallenge.title}</h2><p>{firstChallenge.prompt}</p></div><button className="secondary-button" onClick={() => onComplete(firstChallenge.id)} aria-pressed={complete}>{complete ? <CheckCircledIcon /> : <LightningBoltIcon />}{complete ? "Completed for this session" : "Mark complete"}</button></section> : null}
    </main>
  );
}

function JourneyLandscape() {
  return <svg className="journey-landscape" viewBox="0 0 360 174" fill="none" aria-hidden="true">
    <circle cx="221" cy="67" r="44" fill="#dfa564" />
    <path d="M56 116Q120 44 175 85T286 72L315 137H56Z" fill="#c6c6a9"/>
    <path d="M99 130Q180 98 248 79T344 120L346 139H99Z" fill="#849a88"/>
    <path d="M12 142Q62 67 158 111T293 126Q324 119 354 145H12Z" fill="#42695d"/>
    <path d="M218 97Q148 111 209 117T185 145H126Q239 126 197 121T218 97Z" fill="var(--well-cream)"/>
    <g stroke="#294d46" strokeWidth="2" strokeLinecap="round">
      <path d="M91 62q7-2 12 4 2-8 9-10M124 40q6 0 9 5 4-6 10-6"/>
      <path d="M57 131v-28m13 26V89m239 45V98"/>
    </g>
    <path d="M57 125Q43 121 57 88Q69 117 57 125M70 116Q56 107 70 68Q85 113 70 116M309 121Q296 115 309 77Q324 119 309 121" fill="#294d46"/>
  </svg>;
}

export function WebsitePractice({ challenge, complete, onComplete, onDone }: { challenge: PublicChallenge | undefined; complete: boolean; onComplete: () => void; onDone: () => void }) {
  if (!challenge) return <main className="web-page web-container"><PublicContentEmptyState error={null} loading={false} /></main>;
  return (
    <main className="web-page web-practice" data-testid="practice-screen"><button className="web-back-button" onClick={onDone}><ArrowLeftIcon /> Back to journey</button><div className="web-practice-card"><p className="kicker moss">Practice · {challenge.estimatedMinutes} minutes</p><h1>{challenge.title}</h1><p className="web-practice-lede">Move gently and adapt this prompt to what is safe in your circumstances.</p><div className="web-practice-prompt"><span>01</span><p>{challenge.prompt}</p></div>{challenge.scriptureReference ? <blockquote><span>Read and reflect on this passage in your preferred translation.</span><cite>{challenge.scriptureReference}</cite></blockquote> : null}<p className="web-session-note">This completion is temporary and is not saved to an account.</p><button className="primary-button mineral-button" onClick={complete ? onDone : onComplete}>{complete ? <><CheckCircledIcon /> Done for this session</> : "Complete practice"}</button></div></main>
  );
}

function ListeningPractice({ series, onNavigate }: { series: PublicStorySeries[]; onNavigate: Navigate }) {
  const readings = conversationSlugs.map(slug => series.find(item => item.slug === slug)).filter((item): item is PublicStorySeries => Boolean(item));
  return <section className="listening-practice">
    <div className="practice-intro"><p className="kicker">Free practice · 5 minutes</p><h2>When the plans change</h2>
      <p>Read James 1:19, then take a moment to think of one small disappointment. You can write on paper or simply sit with the question.</p>
      <p>If you’re afraid of someone’s response, keep this exercise private and seek support from someone you trust.</p>
    </div>
    <div className="practice-prompts">
      <ol>
        <li><h3>What happened?</h3><p>“Dinner was at seven. I heard about the change at half past.”</p></li>
        <li><h3>Why did it matter to you?</h3><p>“I felt left out because I was looking forward to our time together.”</p></li>
        <li><h3>What could you ask for next time?</h3><p>“When plans change, could we send each other a quick message?”</p></li>
      </ol>
      <p className="kicker moss">A quiet prayer</p><p>God, help me listen with patience and speak honestly about what I need. Amen.</p>
      {readings.map(story => <RouteLink key={story.id} className="related-reading" to={storyPath(story)} navigate={onNavigate}><strong>{story.title}</strong></RouteLink>)}
      <button className="web-text-button" onClick={() => { track("guide_print"); window.print(); }}>Print this practice</button>
      <div className="guide-feedback">
        <h3>Would you try another six days?</h3>
        <p>We’re considering a seven-day guide to better conversations. Tell us which moment you’d like help with next, without sharing anyone’s personal details.</p>
        <a className="web-text-button" onClick={() => track("guide_feedback")} href={"mailto:" + editorialEmail + "?subject=Seven%20Days%20of%20Better%20Conversations"}>Send feedback on the guide</a>
        <p>This opens your email app. Sending feedback shares your email address with our editor and does not sign you up for updates.</p>
      </div>
    </div>
  </section>;
}

export function JourneyStep({ number, title, description, state }: { number: string; title: string; description: ReactNode; state: "done" | "current" | "upcoming" }) {
  return (
    <li className={`journey-step ${state}`}>
      <span>{state === "done" ? <CheckCircledIcon /> : number}</span>
      <p><strong>{title}</strong><small>{description}</small></p>
    </li>
  );
}
