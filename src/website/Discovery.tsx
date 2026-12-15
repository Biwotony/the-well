import { useMemo, useState } from "react";
import {
  ArrowRightIcon,
  CheckCircledIcon,
  LightningBoltIcon,
  MagnifyingGlassIcon,
  ReaderIcon,
} from "@radix-ui/react-icons";
import { type PublicContentCatalog } from "../lib/public-content";
import { type Navigate, storyPath, RouteLink } from "./navigation";
import { rooms, cover, publicCoverSources } from "./content";
import { Sunrise } from "./Layout";

export function WebsiteHome({ catalog, error, loading, onNavigate, practiceComplete }: {
  catalog: PublicContentCatalog;
  error: string | null;
  loading: boolean;
  onNavigate: Navigate;
  practiceComplete: boolean;
}) {
  const featured = catalog.series[0];
  const challenge = catalog.challenges[0];
  const journey = catalog.journeys[0];
  const more = catalog.series.slice(1, 4);

  return (
    <main className="web-home" data-testid="home-screen">
      <section className="web-hero web-section">
        {featured ? <div className="web-container web-hero-grid">
          <div className="web-hero-copy">
            <p className="kicker hero-kicker">The featured story</p>
            <blockquote>{featured.featuredQuote ? `“${featured.featuredQuote}”` : featured.title}</blockquote>
            <div className="web-hero-actions">
              <RouteLink className="primary-button clay" to={storyPath(featured)} navigate={onNavigate}><ReaderIcon />Read this story</RouteLink>
              <RouteLink className="web-text-button" to={{ screen: "stories" }} navigate={onNavigate}>All stories</RouteLink>
            </div>
          </div>
          <article className="web-featured-story">
            <RouteLink className="web-featured-image-wrap" to={storyPath(featured)} navigate={onNavigate}>
              <img className="web-featured-image" src={cover(featured)} srcSet={publicCoverSources(cover(featured))} sizes="(max-width: 860px) 100vw, 52vw" alt="" width={1430} height={895} fetchPriority="high" />
              <div className="web-featured-caption"><h1>{featured.title}</h1></div>
            </RouteLink>
          </article>
        </div> : <div className="web-container"><PublicContentEmptyState compact error={error} loading={loading} onBrowse={() => onNavigate({ screen: "stories" })} /></div>}
      </section>

      <section className="web-section web-rooms-section" aria-labelledby="rooms-title">
        <div className="web-container">
          <div className="web-section-heading"><div><p className="kicker mineral">Find your room</p><h2 id="rooms-title">What’s on your heart?</h2></div><p>Choose the conversation that feels closest to your life today.</p></div>
          <div className="web-rooms-grid">{rooms.map((room) => (
            <RouteLink className={`web-room-card ${room.accent}`} key={room.id} to={{ screen: "stories", room: room.id }} navigate={onNavigate}>
              <span>{room.number}</span><h3>{room.name}</h3><p>{room.description}</p>
            </RouteLink>
          ))}</div>
        </div>
      </section>

      {challenge ? <section className="web-section web-path-section" aria-labelledby="path-title-web">
        <div className="web-container web-path-grid">
          <div className="web-path-copy"><p className="kicker moss">A practice for today</p><h2 id="path-title-web">{challenge.title}</h2><p>{challenge.prompt}</p><button className="primary-button mineral-button" onClick={() => onNavigate({ screen: "practice", challengeSlug: challenge.slug })}>{practiceComplete ? <CheckCircledIcon /> : <LightningBoltIcon />}{practiceComplete ? "Completed for this session" : "Begin this practice"}</button></div>
          <div className="web-path-card"><div className="web-path-topline"><span>{challenge.estimatedMinutes} minute practice</span><strong>Level {challenge.levelRequired}</strong></div><p className="web-path-question"><em>Reflect:</em> {challenge.scriptureReference ?? "Take a quiet moment before you begin."}</p><p className="web-session-note">Completion stays in this browser session and resets when you reload the page.</p>{journey ? <button className="web-text-button" onClick={() => onNavigate({ screen: "journey", journeySlug: journey.slug })}>View the related journey <ArrowRightIcon /></button> : null}</div>
        </div>
      </section> : null}

      {more.length > 0 && <section className="web-section web-stories-section" aria-labelledby="stories-title-web">
        <div className="web-container">
          <div className="web-section-heading compact">
            <div><p className="kicker">From the library</p><h2 id="stories-title-web">More honest stories</h2></div>
            <RouteLink className="web-text-button" to={{ screen: "stories" }} navigate={onNavigate}>See all stories</RouteLink>
          </div>
          <div className="web-story-grid">{more.map((story) => (
            <RouteLink className="web-story-card" key={story.id} to={storyPath(story)} navigate={onNavigate}>
              <img src={cover(story)} srcSet={publicCoverSources(cover(story))} sizes="(max-width: 640px) 100vw, (max-width: 860px) 50vw, 33vw" alt="" width={960} height={720} loading="lazy" />
              <span className="web-story-card-copy"><strong>{story.title}</strong><em>{story.summary}</em></span>
            </RouteLink>
          ))}</div>
        </div>
      </section>}

      {!challenge && !loading && <section className="web-section conversation-band">
        <div className="web-container">
          <div><p className="kicker">A five-minute practice</p><h2>When the plans change</h2></div>
          <div><p>Try finding the words for one small disappointment before you bring it into a conversation.</p>
            <RouteLink className="primary-button" to={{ screen: "journey" }} navigate={onNavigate}>Try the free practice</RouteLink></div>
        </div>
      </section>}
    </main>
  );
}

export function PublicContentEmptyState({ compact = false, error, loading, onBrowse }: { compact?: boolean; error: string | null; loading: boolean; onBrowse?: () => void }) {
  if (loading) return <section className="story-loading" data-testid="public-content-state" role="status" aria-busy="true">
    <div><Sunrise /><span>Opening the library…</span><i /><i /><i /></div><div className="cover-placeholder" aria-hidden="true" />
  </section>;
  return (
    <section className={`web-content-state ${compact ? "compact" : ""}`} aria-live="polite" data-testid="public-content-state">
      <p className="kicker mineral">Our Honest Days</p>
      <h2>{error ? "We couldn’t open this page right now." : "There’s nothing to read here just yet."}</h2>
      <p>{error ? "Please check your connection and try again." : "You can explore the library or try a short practice while you wait."}</p>
      {error && <button className="secondary-button" onClick={() => window.location.reload()}>Try again</button>}
      {onBrowse && <button className="secondary-button" onClick={onBrowse}>Check the story library</button>}
    </section>
  );
}

export function WebsiteStories({ catalog, error, loading, onNavigate, roomId }: { catalog: PublicContentCatalog; error: string | null; loading: boolean; onNavigate: Navigate; roomId?: string }) {
  const [query, setQuery] = useState("");
  const room = rooms.find(item => item.id === roomId);
  const visibleStories = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return catalog.series.filter(story => {
      const text = `${story.title} ${story.summary}`;
      return (!room || room.topics.test([text, ...story.sensitiveTopics].join(" "))) && text.toLocaleLowerCase().includes(normalized);
    });
  }, [catalog.series, query, room]);

  return (
    <main className="web-page web-container web-story-library" data-testid="stories-screen">
      <div className="web-page-intro"><p className="kicker">Story library</p><h1>{room?.name ?? "Stories for the season you’re in"}</h1>
        <p>{room?.description ?? "Explore Christian reflections on the relationships and changes that shape us."}</p></div>
      <nav className="room-filter" aria-label="Filter by room">
        <RouteLink to={{ screen: "stories" }} navigate={onNavigate} aria-current={!room ? "page" : undefined}>All stories</RouteLink>
        {rooms.map(item => <RouteLink key={item.id} to={{ screen: "stories", room: item.id }} navigate={onNavigate} aria-current={room === item ? "page" : undefined}>{item.name.split(" ")[1]}</RouteLink>)}
      </nav>
      {catalog.series.length ? <label className="web-story-search" htmlFor="story-search"><MagnifyingGlassIcon /><span className="sr-only">Search stories</span><input id="story-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search titles and summaries" /></label> : null}
      <p className="sr-only" role="status">{!loading && !error ? `${visibleStories.length} ${visibleStories.length === 1 ? "story" : "stories"} found.` : ""}</p>
      {visibleStories.length ? <div className="web-library-grid">
        {visibleStories.map((story, index) => (
          <RouteLink className={`web-library-card ${index === 0 ? "featured" : ""}`} key={story.id} navigate={onNavigate} to={storyPath(story)}>
            <img src={cover(story)} srcSet={publicCoverSources(cover(story))} sizes="(max-width: 860px) calc(100vw - 40px), 45vw" alt="" width={960} height={720} loading={index === 0 ? "eager" : "lazy"} />
            <span><small>Editorial reflection</small><strong>{story.title}</strong><em>{story.summary}</em><b>Read story</b></span>
          </RouteLink>
        ))}
      </div> : catalog.series.length ? <section className="web-content-state compact">
        {query && <p className="kicker mineral">No matching stories</p>}
        <h2>{query ? "Try a broader word or clear the search." : "There aren’t any stories in this room yet."}</h2>
        {query ? <button className="secondary-button" onClick={() => setQuery("")}>Clear search</button>
          : <RouteLink className="web-text-button" navigate={onNavigate} to={{ screen: "stories" }}>Browse the full library</RouteLink>}
      </section> : <PublicContentEmptyState error={error} loading={loading} />}
    </main>
  );
}
