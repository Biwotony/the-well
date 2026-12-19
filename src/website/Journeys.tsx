import { track } from "../lib/analytics";
import { type ReactNode } from "react";
import { ArrowLeftIcon, ArrowRightIcon, CheckCircledIcon, LightningBoltIcon } from "@radix-ui/react-icons";
import {
  type PublicChallenge,
  type PublicJourney,
  type PublicJourneyStep,
  type PublicStorySeries,
} from "../lib/public-content";
import { type WebsiteRoute, type Navigate, storyPath, RouteLink } from "./navigation";
import { editorialEmail, conversationSlugs } from "./content";
import { PublicContentEmptyState } from "./Discovery";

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
        <div className="web-page-intro"><p className="kicker moss">Guided journeys</p><h1>Finding the words to talk again</h1><p>Try this exercise on your own, then choose a story to read when you’re ready.</p></div>
        <ListeningPractice series={series} onNavigate={onNavigate} />
        {journeys.length ? <div className="web-journey-library">{journeys.map((item) => <button key={item.id} onClick={() => onNavigate({ screen: "journey", journeySlug: item.slug })}><span><small>{item.durationDays} days</small><strong>{item.title}</strong><em>{item.summary}</em></span><ArrowRightIcon /></button>)}</div> : error || loading ? <PublicContentEmptyState error={error} loading={loading} /> : null}
      </main>
    );
  }

  const firstChallenge = steps?.map((step) => challenges.find((item) => item.id === step.challengeId)).find(Boolean);

  const complete = Boolean(firstChallenge && completedChallenges.has(firstChallenge.id));

  return (
    <main className="web-page web-container" data-testid="journey-screen">
      <button className="web-back-button" onClick={() => onNavigate({ screen: "journey" })}><ArrowLeftIcon /> All journeys</button>
      <div className="web-page-intro"><p className="kicker moss">{journey.durationDays} day journey</p><h1>{journey.title}</h1><p>{journey.summary}</p></div>
      <div className="web-journey-grid">
        <section className="web-journey-overview">
          <div className="web-path-topline"><span>{steps?.length ?? 0} guided steps</span><strong>Progress stays private</strong></div>
          <p>Take these steps at your own pace. Completed practices stay private for this visit and reset when you reload the page.</p>
          {firstChallenge ? <button className="primary-button mineral-button" onClick={() => onNavigate({ screen: "practice", challengeSlug: firstChallenge.slug })}>Open the first practice <ArrowRightIcon /></button> : null}
        </section>
        {steps ? <ol className="web-journey-steps">{steps.map((step, index) => {
          const reading = series.find(item => item.id === step.storySeriesId || step.description.startsWith("Read " + item.title + "."));
          const description = step.opening ? <>
            <span>{step.opening}</span>
            {reading ? <span>Today’s story: <RouteLink to={storyPath(reading)} navigate={onNavigate}>{reading.title}</RouteLink></span> : null}
            {step.scriptureReference ? <span><strong>{step.scriptureReference}</strong> {step.scriptureContext}</span> : null}
            <span>{step.conversation}</span>
            {step.reflectionQuestions.map(q => <span key={q}>{q}</span>)}
            <span><strong>One small practice:</strong> {step.practice}</span>
            <span><strong>Prayer:</strong> {step.prayer}</span>
            <span>{step.tomorrowInvitation}</span>
          </> : step.description;
          return <JourneyStep key={step.id} number={String(step.stepNumber).padStart(2, "0")} title={step.title} description={description} state={step.challengeId && completedChallenges.has(step.challengeId) ? "done" : index === 0 ? "current" : "upcoming"} />;
        })}</ol> : <p role="status">Loading the journey steps…</p>}
      </div>
      {firstChallenge ? <section className="web-today-card"><div><p className="kicker moss">Suggested practice · {firstChallenge.estimatedMinutes} minutes</p><h2>{firstChallenge.title}</h2><p>{firstChallenge.prompt}</p></div><button className="secondary-button" onClick={() => onComplete(firstChallenge.id)} aria-pressed={complete}>{complete ? <CheckCircledIcon /> : <LightningBoltIcon />}{complete ? "Completed for this session" : "Mark complete"}</button></section> : null}
    </main>
  );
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
