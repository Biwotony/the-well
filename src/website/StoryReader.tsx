import { ReaderGate } from "../ReaderGate";
import { readingSession, preference, track } from "../lib/analytics";
import { useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, ArrowRightIcon } from "@radix-ui/react-icons";
import { type PublicStoryEpisode, type PublicStorySeries } from "../lib/public-content";
import { type WebsiteRoute, storyPath, RouteLink, websiteRoutePath } from "./navigation";
import { conversationSlugs, cover, publicCoverSources } from "./content";
import { PublicContentEmptyState } from "./Discovery";
import { CopyLink } from "./CopyLink";

function ReadingLine() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    const story = el?.closest("main")?.querySelector(".web-reader-body");
    if (!el || !story) return;
    let frame = 0;
    const session = readingSession();
    let scrollSeen = false;
    const engagement = window.setInterval(() => {
      const rect = story.getBoundingClientRect();
      session.second(scrollSeen && document.visibilityState === "visible" && document.hasFocus()
        && rect.top < window.innerHeight && rect.bottom > 0);
    }, 1000);
    const update = () => {
      frame = 0;
      const rect = story.getBoundingClientRect();
      const depth = (window.innerHeight * 0.8 - rect.top) / Math.max(1, rect.height);
      const end = story.querySelector(".reflection-heading, .web-reader-checkin");
      const height = end ? end.getBoundingClientRect().top - rect.top : rect.height;
      const progress = (window.innerHeight * .8 - rect.top) / Math.max(1, height);
      if (scrollSeen) session.progress(progress);
      el.style.transform = `scaleX(${Math.min(1, Math.max(0, depth))})`;
    };
    const tick = () => { if (!frame) frame = requestAnimationFrame(update); };
    const resize = new ResizeObserver(tick);
    resize.observe(story);
    const onScroll = () => { scrollSeen = preference() === "allow"; tick(); };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", tick);
    update();
    return () => {
      resize.disconnect();
      window.clearInterval(engagement);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", tick);
      cancelAnimationFrame(frame);
    };
  }, []);
  return <div ref={bar} className="reading-line" aria-hidden="true" />;
}

function StoryText({ body }: { body: string }) {
  return <>{body.split(/\n\s*\n/).filter(Boolean).map((text, index) => {
    if (/^Reflection questions\s*:?\s*$/i.test(text)) return <h2 className="reflection-heading" key={index}>Reflection questions</h2>;
    const lines = text.trim().split(/\r?\n/);
    if (lines.every(line => /^\d+[.)]\s+/.test(line))) {
      return <ol className="reflection-list" start={Number.parseInt(lines[0], 10)} key={index}>
        {lines.map((line, i) => <li key={i}>{line.replace(/^\d+[.)]\s+/, "")}</li>)}
      </ol>;
    }
    return <p key={index}>{text}</p>;
  })}</>;
}

function ShareStory({ path, title }: { path: string; title: string }) {
  const [fallback, setFallback] = useState(false);
  if (!navigator.share || fallback) return <CopyLink path={path} label="Copy link to share" />;
  return <button type="button" className="web-text-button" onClick={async () => {
    try {
      await navigator.share({ title, url: "https://ourhonestdays.com" + path });
      track("share");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setFallback(true);
    }
  }}>Share this story</button>;
}

export function WebsiteStoryReader({ currentEpisodeNumber, episodes, loading, onNavigate, series, stories, opened, error }: {
  opened: Record<string, PublicStoryEpisode[]>;
  stories: PublicStorySeries[];
  error: string | null;
  currentEpisodeNumber: number;
  episodes: PublicStoryEpisode[] | undefined;
  loading: boolean;
  onNavigate: (route: WebsiteRoute) => void;
  series: PublicStorySeries | undefined;
}) {
  const [reflection, setReflection] = useState("");
  const episode = episodes?.find((item) => item.episodeNumber === currentEpisodeNumber);
  const currentIndex = episode ? episodes?.findIndex((item) => item.id === episode.id) ?? -1 : -1;
  const previous = currentIndex > 0 ? episodes?.[currentIndex - 1] : undefined;
  const next = currentIndex >= 0 ? episodes?.[currentIndex + 1] : undefined;

  if (!series || error) {
    return <main className="web-page web-container"><PublicContentEmptyState error={error} loading={loading} onBrowse={() => onNavigate({ screen: "stories" })} /></main>;
  }
  if (!episodes) {
    return <main className="web-page web-container"><PublicContentEmptyState error={null} loading /></main>;
  }
  if (!episode) {
    return <main className="web-page web-container"><section className="web-content-state"><p className="kicker mineral">Episode unavailable</p><h1>We couldn’t find this episode.</h1><p>You can find other stories in the library.</p><button className="secondary-button" onClick={() => onNavigate({ screen: "stories" })}>Return to stories</button></section></main>;
  }

  const aboutConversation = conversationSlugs.includes(series.slug);
  // Use only the stories already loaded in this tab. Never store reading history.
  const others = stories.filter(item => item.id !== series.id);
  const unread = others.filter(item => !opened[item.id]?.length);
  const candidates = unread.length ? unread : others;
  const sharedTopics = (item: PublicStorySeries) => item.sensitiveTopics.filter(topic => series.sensitiveTopics.includes(topic)).length;
  const related = (aboutConversation && candidates.find(item => conversationSlugs.includes(item.slug)))
    || candidates.sort((a, b) => sharedTopics(b) - sharedTopics(a))[0];

  return (
    <main className="web-reader" data-testid="story-reader">
      {!episode.locked && <ReadingLine />}
      <div className="web-container web-reader-topbar"><button className="web-back-button" onClick={() => onNavigate({ screen: "stories" })} aria-label="Back to Stories"><ArrowLeftIcon /> Back to Stories</button><CopyLink path={websiteRoutePath(storyPath(series, episode.episodeNumber))} label="Copy story link" /></div>
      <article>
        <header className="web-reader-header web-container">
          <div><p className="kicker clay-text">{episodes.length > 1 ? `Part ${currentIndex + 1} of ${episodes.length}` : "Editorial reflection"} · {episode.readingMinutes} min read</p><h1>{episode.title}</h1><p className="web-reader-deck">{episode.excerpt}</p></div>
          <img src={cover(series)} srcSet={publicCoverSources(cover(series))} sizes="(max-width: 860px) 100vw, 52vw" alt="" width={1430} height={895} fetchPriority="high" />
        </header>
        <div className="web-reader-body">
          <details className="web-series-index">
            <summary>{series.title} · {episodes.length} {episodes.length === 1 ? "part" : "parts"}</summary>
            <p>{series.summary}</p>
            <ol>
              {episodes.map((item) => <li key={item.id}><button aria-current={item.id === episode.id ? "page" : undefined} onClick={() => onNavigate({ screen: "story", seriesSlug: series.slug, episodeNumber: item.episodeNumber })}><span>Part {item.episodeNumber}</span>{item.title}</button></li>)}
            </ol>
          </details>
          {episode.locked ? <>
            <div className="story-teaser"><StoryText body={episode.body} /></div>
            <ReaderGate key={episode.id} slug={series.slug} />
          </> : <>
          <StoryText body={episode.body} />
          <ShareStory key={episode.id} path={websiteRoutePath(storyPath(series, episode.episodeNumber))} title={series.title} />
          <div className="reader-reflection web-reader-checkin"><p className="kicker moss">A private pause</p><h2>What would help you receive this story with care?</h2><p>Your choice stays only in this browser session and is never sent to the database.</p><div className="web-reflection-options">{["I want to sit with this", "I want to talk with someone", "I am ready to keep reading"].map((option) => <button className={reflection === option ? "selected" : ""} key={option} onClick={() => setReflection(option)} aria-pressed={reflection === option}>{option}</button>)}</div>{reflection ? <p className="web-reflection-response" role="status">Your pause is noted for this session. Move at the pace that feels safe.</p> : null}</div>
          {aboutConversation && <RouteLink className="related-reading practice-link" to={{ screen: "journey" }} navigate={onNavigate}>
            <span className="kicker moss">A free five-minute practice</span><strong>When the plans change</strong>
          </RouteLink>}
          {!next && related && <RouteLink className="related-reading" to={storyPath(related)} navigate={onNavigate}>
            <img src={cover(related)} srcSet={publicCoverSources(cover(related))} sizes="136px" alt="" width={136} height={132} loading="lazy" />
            <span><span className="kicker">Read next</span><strong>{related.title}</strong></span>
          </RouteLink>}
          <nav className="web-episode-nav" aria-label="Story episodes">
            {previous ? <button className="secondary-button" onClick={() => onNavigate({ screen: "story", seriesSlug: series.slug, episodeNumber: previous.episodeNumber })}><ArrowLeftIcon /> Part {previous.episodeNumber}</button> : <span />}
            {next ? <button className="primary-button clay" onClick={() => onNavigate({ screen: "story", seriesSlug: series.slug, episodeNumber: next.episodeNumber })}>Continue to Part {next.episodeNumber} <ArrowRightIcon /></button> : <button className="primary-button clay" onClick={() => onNavigate({ screen: "stories" })}>Explore another story <ArrowRightIcon /></button>}
          </nav>
          </>}
        </div>
      </article>
    </main>
  );
}
