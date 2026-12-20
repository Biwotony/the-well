import {
  configured,
  preference,
  setPreference,
  watchPreference,
  pauseAnalytics,
  track,
  visit,
} from "../lib/analytics";
import { useLayoutEffect, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircledIcon,
  DashboardIcon,
  HomeIcon,
  LightningBoltIcon,
  LockClosedIcon,
  MagnifyingGlassIcon,
  PersonIcon,
  ReaderIcon,
  SewingPinIcon,
} from "@radix-ui/react-icons";
import {
  BottomSheet,
  Carousel,
  FlowStack,
  KeyboardInput,
  MobileScroll,
  useKeyboard,
  type FlowControls,
  type FlowScreen,
} from "../mobile";
import {
  isSupabaseConfigured,
  loadEditorialAuthState,
  requestMagicLink,
  signOut,
  subscribeToAuthChanges,
  type EditorialAuthState,
} from "../lib/supabase";
import { loadEditorialQueue, publishEditorialItem, type EditorialQueueItem } from "../lib/editorial";
import {
  getPublicContentRepository,
  type PublicContentCatalog,
  type PublicContentRepository,
  type PublicJourneyStep,
  type PublicStoryEpisode,
} from "../lib/public-content";
import {
  demoChallenges,
  demoEpisodes,
  demoJourneys,
  demoJourneySteps,
  demoPublicContentRepository,
  demoSeries,
} from "../lib/public-content-fixtures";
import {
  type RootScreen,
  type WebsiteScreen,
  type WebsiteRoute,
  routeHref,
  RouteLink,
  isLocalDemoRequested,
  readWebsiteRoute,
  websiteRoutePath,
  routeScreen,
} from "../website/navigation";
import { type PublicContentState, defaultImage, cover } from "../website/content";
import { SiteHeader, WebsiteDialog, WebsiteTabBar, SiteFooter } from "../website/Layout";
import { CookieConsentModal } from "../website/CookieConsentModal";
import { WebsiteHome, WebsiteStories } from "../website/Discovery";
import { WebsiteStoryReader } from "../website/StoryReader";
import { WebsiteJourney, WebsitePractice, JourneyStep } from "../website/Journeys";
import { ReaderAbout, ReaderPrivacy } from "../website/Information";
import { WebsiteStudio, EditorialQueueCard } from "../website/Studio";
import { type ResponsiveWebsiteProps } from "../website/props";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/dm-serif-display/latin-400.css";

type OurHonestDaysAppMode = "website" | "device";

const storyCards = [
  {
    eyebrow: "Repair after conflict",
    title: "Grace in the Quiet",
    detail: "3 parts · 18 min",
    image: "/assets/the-well/story-grace-in-the-quiet.webp",
  },
  {
    eyebrow: "Faith through change",
    title: "The Middle of Becoming",
    detail: "4 parts · 24 min",
    image: "/assets/the-well/hero-learning-to-stay.webp",
  },
  {
    eyebrow: "Honest intimacy",
    title: "What We Could Finally Say",
    detail: "2 parts · 12 min",
    image: "/assets/the-well/story-grace-in-the-quiet.webp",
  },
];

export default function OurHonestDaysApp({ mode = "device" }: { mode?: OurHonestDaysAppMode }) {
  const [authOpen, setAuthOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [editorialAuth, setEditorialAuth] = useState<EditorialAuthState>({ status: "loading" });
  const [editorialQueue, setEditorialQueue] = useState<EditorialQueueItem[]>([]);
  const [editorialQueueLoading, setEditorialQueueLoading] = useState(false);
  const [editorialQueueError, setEditorialQueueError] = useState("");
  const [pendingApproval, setPendingApproval] = useState<EditorialQueueItem | null>(null);
  const [, setPracticeComplete] = useState(false);
  const practiceCompleteRef = useRef(false);
  const [approvalBusy, setApprovalBusy] = useState(false);

  useEffect(() => {
    let active = true;
    let unsubscribe: () => void = () => undefined;

    const refresh = async () => {
      const state = await loadEditorialAuthState();
      if (active) setEditorialAuth(state);
    };

    void refresh();
    void subscribeToAuthChanges(() => void refresh()).then((stop) => {
      if (active) unsubscribe = stop;
      else stop();
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (editorialAuth.status !== "authorized") {
      setEditorialQueue([]);
      setEditorialQueueLoading(false);
      return;
    }

    let active = true;
    setEditorialQueueLoading(true);
    setEditorialQueueError("");
    void loadEditorialQueue().then(
      (items) => {
        if (!active) return;
        setEditorialQueue(items);
        setEditorialQueueLoading(false);
      },
      (error: unknown) => {
        if (!active) return;
        setEditorialQueueError(error instanceof Error ? error.message : "The editorial queue could not be loaded.");
        setEditorialQueueLoading(false);
      },
    );
    return () => { active = false; };
  }, [editorialAuth]);

  async function handleMagicLink(event: FormEvent) {
    event.preventDefault();
    if (!email.trim()) return;

    setAuthBusy(true);
    setAuthMessage("");
    try {
      const result = await requestMagicLink(email.trim());
      setAuthMessage(result.message);
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : "Magic Link could not be sent.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleApproval() {
    setApprovalBusy(true);
    try {
      if (editorialAuth.status !== "authorized") throw new Error("Sign in with an editor account to publish.");
      if (!pendingApproval) throw new Error("Choose an in-review item before publishing.");

      await publishEditorialItem(pendingApproval.id);

      setEditorialQueue((items) => items.filter((item) => item.id !== pendingApproval.id));
      setPendingApproval(null);
      setApprovalOpen(false);
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : "Approval failed.");
      setApprovalOpen(false);
      setAuthOpen(true);
    } finally {
      setApprovalBusy(false);
    }
  }

  async function handleSignOut() {
    setAuthBusy(true);
    try {
      await signOut();
      setEditorialAuth({ status: "signed_out" });
      setAuthMessage("You are signed out.");
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : "Sign out could not be completed.");
    } finally {
      setAuthBusy(false);
    }
  }

  if (mode === "website") {
    return (
      <ResponsiveWebsite
        key={editorialAuth.status === "authorized" || editorialAuth.status === "unauthorized" ? editorialAuth.userId : "guest"}
        approvalBusy={approvalBusy}
        approvalOpen={approvalOpen}
        authBusy={authBusy}
        editorialAuth={editorialAuth}
        editorialQueue={editorialQueue}
        editorialQueueError={editorialQueueError}
        editorialQueueLoading={editorialQueueLoading}
        authMessage={authMessage}
        authOpen={authOpen}
        email={email}
        onApproval={handleApproval}
        onApprovalOpenChange={setApprovalOpen}
        onAuthOpenChange={setAuthOpen}
        onEmailChange={setEmail}
        onMagicLink={handleMagicLink}
        onReview={(item) => {
          setPendingApproval(item);
          setApprovalOpen(true);
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  function rootScreen(kind: RootScreen): FlowScreen {
    return {
      id: kind,
      footerHeight: 74,
      footer: (flow) => (
        <BottomNav
          current={kind}
          onNavigate={(next) => flow.replace(rootScreen(next))}
        />
      ),
      render: (flow) => {
        if (kind === "stories") return <StoriesScreen flow={flow} />;
        if (kind === "journey") {
          return (
            <JourneyScreen
              complete={practiceCompleteRef.current}
              onComplete={() => {
                practiceCompleteRef.current = true;
                setPracticeComplete(true);
              }}
            />
          );
        }
        if (kind === "studio") {
          return (
            <StudioScreen
              auth={editorialAuth}
              queue={editorialQueue}
              queueError={editorialQueueError}
              queueLoading={editorialQueueLoading}
              onReview={(item) => {
                setPendingApproval(item);
                setApprovalOpen(true);
              }}
              onSignIn={() => setAuthOpen(true)}
              onSignOut={handleSignOut}
            />
          );
        }

        return (
          <HomeScreen
            flow={flow}
            practiceComplete={practiceCompleteRef.current}
            onPractice={() => flow.push(practiceScreen())}
            onSignIn={() => setAuthOpen(true)}
          />
        );
      },
    };
  }

  function storyScreen(): FlowScreen {
    return {
      id: "learning-to-stay",
      headerHeight: 58,
      header: (flow) => <ScreenHeader title="Learning to Stay" onBack={flow.pop} />,
      render: () => <StoryReader />,
    };
  }

  function practiceScreen(): FlowScreen {
    return {
      id: "daily-practice",
      headerHeight: 58,
      header: (flow) => <ScreenHeader title="Week 2 · Listening" onBack={flow.pop} />,
      render: (flow) => (
        <PracticeScreen
          complete={practiceCompleteRef.current}
          onComplete={() => {
            practiceCompleteRef.current = true;
            setPracticeComplete(true);
          }}
          onDone={flow.pop}
        />
      ),
    };
  }

  function HomeScreen({
    flow,
    practiceComplete: isComplete,
    onPractice,
    onSignIn,
  }: {
    flow: FlowControls;
    practiceComplete: boolean;
    onPractice: () => void;
    onSignIn: () => void;
  }) {
    return (
      <MobileScroll className="app-screen well-screen">
        <main className="home-content screen-content" data-testid="home-screen">
          <header className="brand-header">
            <div>
              <p className="wordmark">OUR HONEST DAYS</p>
              <p className="brand-note">Stories for the becoming</p>
            </div>
            <button className="icon-button" onClick={onSignIn} aria-label="Sign in">
              <PersonIcon />
            </button>
          </header>

          <section className="quote-section" aria-labelledby="featured-quote">
            <p className="kicker">Featured story</p>
            <blockquote id="featured-quote">
              “We stopped trying to win and started trying to understand.”
            </blockquote>
          </section>

          <img
            className="hero-photo"
            src="/assets/the-well/hero-learning-to-stay.webp"
            srcSet="/assets/the-well/hero-learning-to-stay-768.webp 768w, /assets/the-well/hero-learning-to-stay.webp 1430w"
            sizes="390px"
            alt="A couple sharing a warm, knowing look"
            draggable={false}
          />

          <section className="featured-copy">
            <h1>Learning to Stay</h1>
            <p className="story-meta">A 5-part story · Part 1</p>
            <button className="primary-button clay" onClick={() => flow.push(storyScreen())}>
              Read their story <ArrowRightIcon />
            </button>
          </section>

          <section className="path-section" aria-labelledby="path-title">
            <div className="section-heading-row">
              <div>
                <p className="kicker moss">Your path today</p>
                <h2 id="path-title">Week 2 · Listening</h2>
              </div>
              <span className="level-pill">Level 3</span>
            </div>
            <p className="practice-prompt">Ask: What have I missed lately?</p>
            <button className="secondary-button" onClick={onPractice}>
              {isComplete ? <CheckCircledIcon /> : <LightningBoltIcon />}
              {isComplete ? "Practice complete" : "Begin practice"}
            </button>
          </section>

          <section className="discover-section" aria-labelledby="discover-title">
            <div className="section-heading-row">
              <div>
                <p className="kicker mineral">You are not alone</p>
                <h2 id="discover-title">More honest stories</h2>
              </div>
              <button className="text-button" onClick={() => flow.replace(rootScreen("stories"))}>
                See all
              </button>
            </div>
            <Carousel ariaLabel="More stories" className="story-carousel" contentClassName="story-carousel-track">
              {storyCards.map((story) => (
                <button className="story-card" key={story.title} onClick={() => flow.push(storyScreen())}>
                  <img src={story.image} alt="" draggable={false} />
                  <span className="story-card-copy">
                    <span className="story-card-eyebrow">{story.eyebrow}</span>
                    <strong>{story.title}</strong>
                    <span>{story.detail}</span>
                  </span>
                </button>
              ))}
            </Carousel>
          </section>

        </main>
      </MobileScroll>
    );
  }

  function StoriesScreen({ flow }: { flow: FlowControls }) {
    return (
      <MobileScroll className="app-screen well-screen">
        <main className="root-screen-content screen-content" data-testid="stories-screen">
          <PageIntro
            kicker="Discover"
            title="Stories that make room for truth."
            body="Choose a story that speaks to what you’re living through today."
          />
          <div className="search-field" role="search">
            <MagnifyingGlassIcon aria-hidden="true" />
            <span>Search stories and topics</span>
          </div>
          <div className="topic-row" aria-label="Story topics">
            <button className="topic-chip active">All stories</button>
            <button className="topic-chip">Marriage</button>
            <button className="topic-chip">Singleness</button>
            <button className="topic-chip">Repair</button>
          </div>
          <div className="story-list">
            {storyCards.map((story, index) => (
              <button className="story-list-item" key={story.title} onClick={() => flow.push(storyScreen())}>
                <img src={story.image} alt="" draggable={false} />
                <span>
                  <small>{story.eyebrow}</small>
                  <strong>{index === 0 ? "Grace in the Quiet" : story.title}</strong>
                  <em>{story.detail}</em>
                </span>
                <ArrowRightIcon />
              </button>
            ))}
          </div>
        </main>
      </MobileScroll>
    );
  }

  function JourneyScreen({ complete, onComplete }: { complete: boolean; onComplete: () => void }) {
    return (
      <MobileScroll className="app-screen well-screen">
        <main className="root-screen-content screen-content" data-testid="journey-screen">
          <PageIntro
            kicker="Your journey"
            title="A More Present Love"
            body="Four gentle weeks of listening, naming needs, repair, and shared spiritual rhythm."
          />
          <div className="journey-overview">
            <div className="journey-level-row">
              <span>Level 3 · Deepening</span>
              <strong>620 points</strong>
            </div>
            <div className="progress-track" role="progressbar" aria-label="Journey 43 percent complete" aria-valuemin={0} aria-valuemax={100} aria-valuenow={43}>
              <span style={{ width: "43%" }} />
            </div>
            <p>6 of 14 practices complete</p>
          </div>
          <ol className="journey-steps">
            <JourneyStep number="01" title="Notice" description="Slow down enough to see what is here." state="done" />
            <JourneyStep number="02" title="Listen" description="Make room before preparing an answer." state="current" />
            <JourneyStep number="03" title="Name" description="Speak needs without accusation." state="upcoming" />
            <JourneyStep number="04" title="Repair" description="Return with honesty and gentleness." state="upcoming" />
          </ol>
          <section className="today-practice-card">
            <p className="kicker moss">Today · 6 minutes</p>
            <h2>Listen for what is underneath</h2>
            <p>Ask one curious question before offering advice.</p>
            <button className="secondary-button" onClick={onComplete}>
              {complete ? <CheckCircledIcon /> : <LightningBoltIcon />}
              {complete ? "Completed · +20 points" : "Mark today complete"}
            </button>
          </section>
        </main>
      </MobileScroll>
    );
  }

  function StudioScreen({
    auth,
    queue,
    queueError,
    queueLoading,
    onReview,
    onSignIn,
    onSignOut,
  }: {
    auth: EditorialAuthState;
    queue: EditorialQueueItem[];
    queueError: string;
    queueLoading: boolean;
    onReview: (item: EditorialQueueItem) => void;
    onSignIn: () => void;
    onSignOut: () => void;
  }) {
    if (auth.status !== "authorized") {
      const message = auth.status === "loading"
        ? "Checking your editorial session…"
        : auth.status === "unauthorized"
          ? `This account has the ${auth.role} role and cannot open the editorial studio.`
          : auth.status === "error"
            ? auth.message
            : auth.message ?? "Sign in with an approved editor or administrator account to continue.";

      return (
        <MobileScroll className="app-screen well-screen">
          <main className="root-screen-content screen-content" data-testid="studio-screen">
            <PageIntro kicker="Editorial studio" title="Editorial access is protected." body={message} />
            <div className="studio-banner"><LockClosedIcon /><p><strong>Human approval is required</strong><span>Every public release is tied to an authorized editor session.</span></p></div>
            {auth.status === "loading" ? <p role="status">Checking access…</p> : null}
            {auth.status === "unauthorized" ? <button className="secondary-button studio-login" onClick={onSignOut}>Sign out</button> : null}
            {auth.status === "signed_out" || auth.status === "error" ? <button className="primary-button clay studio-login" onClick={onSignIn}><PersonIcon /> Sign in as an editor</button> : null}
          </main>
        </MobileScroll>
      );
    }

    return (
      <MobileScroll className="app-screen well-screen">
        <main className="root-screen-content screen-content" data-testid="studio-screen">
          <PageIntro
            kicker="Editorial studio"
            title="Nothing publishes itself."
            body="Sign in with your editorial account to manage the library."
          />
          <div className="studio-banner">
            <LockClosedIcon />
            <p><strong>Approval gate active</strong><span>Draft → review → human approval → publish</span></p>
          </div>
          <section className="studio-section">
            <div className="section-heading-row">
              <div><p className="kicker clay-text">Review queue</p><h2>Ready for a human</h2></div>
              <span className="count-pill">{queue.length}</span>
            </div>
            {queueLoading ? <p role="status">Loading the editorial queue…</p> : null}
            {queueError ? <p className="form-message" role="alert">{queueError}</p> : null}
            {!queueLoading && !queueError && queue.length === 0 ? <p className="web-session-note">There are no drafts or in-review stories in the production queue.</p> : null}
            {queue.map((item) => <EditorialQueueCard item={item} key={item.id} onReview={onReview} />)}
          </section>
          <section className="studio-section agent-section">
            <p className="kicker mineral">Four-agent desk</p>
            <h2>Affordable by default</h2>
            <AgentRow name="Story Intelligence" state="Disabled" detail="Themes, risk flags, story insights" />
            <AgentRow name="Content Factory" state="Disabled" detail="Episodes, prompts, challenges" />
            <AgentRow name="Growth & Retention" state="Disabled" detail="Experiments, never direct messages" />
            <AgentRow name="Chief Operator" state="Disabled" detail="Health, costs, recommendations" />
          </section>
          <button className="secondary-button studio-login" onClick={onSignOut}>Sign out</button>
        </main>
      </MobileScroll>
    );
  }

  return (
    <>
      <FlowStack initial={rootScreen("home")} />

      <BottomSheet
        open={authOpen}
        onOpenChange={setAuthOpen}
        title="Sign in to Our Honest Days"
        description="We’ll email you one secure sign-in link. No password needed."
        snap={0.62}
      >
        <form className="sheet-form" onSubmit={handleMagicLink}>
          <label htmlFor="magic-email">Email address</label>
          <KeyboardInput
            id="magic-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
          />
          <button className="primary-button clay" type="submit" disabled={authBusy || !email.trim()}>
            {authBusy ? "Sending…" : "Email my Magic Link"}
          </button>
          {authMessage ? <p className="form-message" role="status">{authMessage}</p> : null}
          <p className="privacy-note"><LockClosedIcon /> Your email is used only for account access and essential service messages.</p>
          {!isSupabaseConfigured() ? <p className="demo-note">Authentication is unavailable in this environment.</p> : null}
        </form>
      </BottomSheet>

      <BottomSheet
        open={approvalOpen}
        onOpenChange={setApprovalOpen}
        title="Approve public release?"
        description="This is the final human checkpoint. The action is written to the immutable editorial audit log."
        snap={0.68}
      >
        <div className="approval-sheet">
          <div className="approval-summary">
            <p className="kicker clay-text">{pendingApproval?.title ?? "Editorial review"}</p>
            <h3>All required checks are complete</h3>
            <ul>
              <li><CheckCircledIcon /> Contributor consent recorded</li>
              <li><CheckCircledIcon /> Safety and privacy review passed</li>
              <li><CheckCircledIcon /> Theology and citations reviewed</li>
              <li><CheckCircledIcon /> Editor preview approved</li>
            </ul>
          </div>
          <button className="primary-button clay" onClick={handleApproval} disabled={approvalBusy}>
            {approvalBusy ? "Recording approval…" : "Approve and publish"}
          </button>
          <button className="secondary-button" onClick={() => setApprovalOpen(false)}>Return to review</button>
        </div>
      </BottomSheet>
    </>
  );
}

const emptyCatalog: PublicContentCatalog = { series: [], challenges: [], journeys: [] };

function ResponsiveWebsite({
  approvalBusy,
  approvalOpen,
  authBusy,
  editorialAuth,
  editorialQueue,
  editorialQueueError,
  editorialQueueLoading,
  authMessage,
  authOpen,
  email,
  onApproval,
  onApprovalOpenChange,
  onAuthOpenChange,
  onEmailChange,
  onMagicLink,
  onReview,
  onSignOut,
}: ResponsiveWebsiteProps) {
  const demoMode = isLocalDemoRequested();
  const [route, setRoute] = useState<WebsiteRoute>(() => readWebsiteRoute());
  const [menuOpen, setMenuOpen] = useState(false);
  const [repository, setRepository] = useState<PublicContentRepository | null | undefined>(demoMode ? demoPublicContentRepository : undefined);
  const [content, setContent] = useState<PublicContentState>(() => demoMode
    ? { catalog: { series: demoSeries, challenges: demoChallenges, journeys: demoJourneys }, loading: false, error: null }
    : { catalog: emptyCatalog, loading: true, error: null });
  const [episodesBySeries, setEpisodesBySeries] = useState<Record<string, PublicStoryEpisode[]>>(() => demoMode
    ? Object.fromEntries(demoSeries.map((series) => [series.id, demoEpisodes.filter((episode) => episode.seriesId === series.id)]))
    : {});
  const [episodeErrors, setEpisodeErrors] = useState<Set<string>>(() => new Set());
  const [stepsByJourney, setStepsByJourney] = useState<Record<string, PublicJourneyStep[]>>(() => demoMode
    ? Object.fromEntries(demoJourneys.map((journey) => [journey.id, demoJourneySteps.filter((step) => step.journeyId === journey.id)]))
    : {});
  const [completedChallenges, setCompletedChallenges] = useState<Set<string>>(() => new Set());
  const completeChallenge = (id: string) => {
    if (!completedChallenges.has(id)) track("practice_complete");
    setCompletedChallenges((current) => new Set(current).add(id));
  };

  useEffect(() => {
    const onPopState = () => { pauseAnalytics(); setMenuOpen(false); setRoute(readWebsiteRoute()); };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (demoMode) return;
    void getPublicContentRepository().then(setRepository).catch(() => setContent({ catalog: emptyCatalog, loading: false, error: "Connection failed" }));
  }, [demoMode]);

  useEffect(() => {
    if (repository === undefined || demoMode) return;
    if (repository === null) {
      setContent({ catalog: emptyCatalog, loading: false, error: null });
      return;
    }
    let active = true;
    setContent((current) => ({ ...current, loading: true, error: null }));
    void repository.loadCatalog().then(
      (catalog) => active && setContent({ catalog, loading: false, error: null }),
      (error: unknown) => active && setContent({ catalog: emptyCatalog, loading: false, error: error instanceof Error ? error.message : "Public content could not be loaded." }),
    );
    return () => { active = false; };
  }, [demoMode, repository]);

  const selectedSeries = route.screen === "story"
    ? content.catalog.series.find((series) => series.slug === route.seriesSlug)
    : undefined;
  const selectedJourney = route.screen === "journey" && route.journeySlug
    ? content.catalog.journeys.find((journey) => journey.slug === route.journeySlug)
    : undefined;

  useEffect(() => {
    if (!repository || !selectedSeries || episodesBySeries[selectedSeries.id]) return;
    void repository.loadEpisodes(selectedSeries.id).then((episodes) => {
      setEpisodesBySeries((current) => ({ ...current, [selectedSeries.id]: episodes }));
    }).catch(() => setEpisodeErrors((current) => new Set(current).add(selectedSeries.id)));
  }, [episodesBySeries, repository, selectedSeries]);

  useEffect(() => {
    if (!repository || !selectedJourney || stepsByJourney[selectedJourney.id]) return;
    void repository.loadJourneySteps(selectedJourney.id).then((steps) => {
      setStepsByJourney((current) => ({ ...current, [selectedJourney.id]: steps }));
    }).catch(() => setStepsByJourney((current) => ({ ...current, [selectedJourney.id]: [] })));
  }, [repository, selectedJourney, stepsByJourney]);

  const navigate = (next: WebsiteRoute) => {
    if (next.screen === "studio" && configured() && !demoMode) {
      pauseAnalytics();
      window.location.assign(routeHref(next));
      return;
    }
    window.history.pushState({}, "", routeHref(next));
    setRoute(next);
    setMenuOpen(false);
    window.requestAnimationFrame(() => {
      document.getElementById("main-content")?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    });
  };

  const screen = routeScreen(route);
  const featuredChallenge = content.catalog.challenges[0];
  const featuredJourney = content.catalog.journeys[0];
  const selectedChallenge = route.screen === "practice"
    ? content.catalog.challenges.find((item) => item.slug === route.challengeSlug)
    : undefined;
  const selectedEpisode = route.screen === "story" && selectedSeries
    ? episodesBySeries[selectedSeries.id]?.find((episode) => episode.episodeNumber === route.episodeNumber)
    : undefined;

  const [consent, setConsent] = useState(preference);
  const allowChoice = !demoMode && configured() && !["studio", "submission", "missing"].includes(screen);
  useEffect(() => watchPreference(() => setConsent(preference())), []);
  useLayoutEffect(() => {
    const ready = screen === "home" || screen === "stories" || (route.screen === "journey" && (!route.journeySlug || (selectedJourney && stepsByJourney[selectedJourney.id]?.length))) || (selectedEpisode && !selectedEpisode.locked) || selectedChallenge;
    visit(allowChoice && ready ? screen : null, websiteRoutePath(route));
  }, [allowChoice, consent, route, stepsByJourney, screen, selectedEpisode, selectedJourney, selectedChallenge]);

  useEffect(() => {
    const robots = document.querySelector('meta[name="robots"]');
    const visible = !demoMode && (screen === "about" || screen === "home" || screen === "stories" || (route.screen === "journey" && (!route.journeySlug || selectedJourney)) || selectedEpisode || selectedChallenge);
    robots?.setAttribute("content", visible ? "index, follow" : "noindex, nofollow, noarchive");
    if (demoMode) return;
    const names: Record<WebsiteScreen, string> = {
      home: "Our Honest Days — Christian stories for relationships and change",
      about: "About Our Honest Days",
      privacy: "Privacy & Analytics Policy — Our Honest Days",
      missing: "Page unavailable — Our Honest Days",
      stories: "Stories — Our Honest Days",
      story: selectedEpisode ? `${selectedEpisode.title} — Our Honest Days` : "Story — Our Honest Days",
      journey: selectedJourney ? `${selectedJourney.title} — Our Honest Days` : "Guided journeys — Our Honest Days",
      practice: selectedChallenge ? `${selectedChallenge.title} — Our Honest Days` : "Practice — Our Honest Days",
      studio: "Editorial Studio — Our Honest Days",
      submission: "Page unavailable — Our Honest Days",
    };
    const canonical = `https://ourhonestdays.com${websiteRoutePath(route)}`;
    const description = screen === "about" ? "Original fiction and grounded Christian reflections on marriage, grief, caregiving and starting again." : screen === "privacy" ? "How we handle reading privacy, email and optional analytics." : selectedSeries?.summary ?? selectedJourney?.summary ?? selectedChallenge?.prompt ?? (screen === "journey"
      ? "Find a guided journey through marriage, family, grief or a fresh start, with daily stories, Scripture, reflection and prayer."
      : "Read Christian stories about relationships, grief, forgiveness and beginning again, with space to reflect in private.");
    const first = selectedJourney && stepsByJourney[selectedJourney.id]?.[0];
    const related = first && content.catalog.series.find(s=>s.id===first.storySeriesId);
    const image = related ? cover(related) : selectedSeries ? cover(selectedSeries) : content.catalog.series[0] ? cover(content.catalog.series[0]) : defaultImage;
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:image"]')?.setAttribute("content", new URL(image, canonical).href);
    document.querySelector('meta[property="og:type"]')?.setAttribute("content", selectedEpisode ? "article" : "website");
    document.title = names[screen];
    document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute("href", canonical);
    document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.setAttribute("content", names[screen]);
    document.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.setAttribute("content", canonical);
  }, [content.catalog.series, demoMode, route, screen, selectedChallenge, selectedEpisode, selectedJourney, selectedSeries, stepsByJourney]);

  return (
    <div className="web-app">
      <a className="web-skip-link" href="#main-content">Skip to content</a>
      {demoMode ? <div className="web-demo-banner" role="status">Local demonstration content · Nothing on this page is published production data.</div> : null}
      <SiteHeader
        active={screen}
        auth={editorialAuth}
        menuOpen={menuOpen}
        onMenuChange={setMenuOpen}
        onNavigate={navigate}
        onSignIn={() => onAuthOpenChange(true)}
        onSignOut={onSignOut}
      />

      <div id="main-content" tabIndex={-1}>
        {screen === "about" && <ReaderAbout onNavigate={navigate} />}
        {screen === "privacy" && <ReaderPrivacy />}
        {screen === "missing" && <main className="web-page web-container"><h1>This page is unavailable.</h1><RouteLink className="web-text-button" to={{ screen: "stories" }} navigate={navigate}>Browse the stories</RouteLink></main>}
        {screen === "home" ? (
          <WebsiteHome
            catalog={content.catalog}
            error={content.error}
            loading={content.loading}
            onNavigate={navigate}
            practiceComplete={Boolean(featuredChallenge && completedChallenges.has(featuredChallenge.id))}
          />
        ) : null}
        {screen === "stories" ? <WebsiteStories roomId={route.screen === "stories" ? route.room : undefined} catalog={content.catalog} error={content.error} loading={content.loading} onNavigate={navigate} /> : null}
        {screen === "journey" ? (
          <WebsiteJourney
            series={content.catalog.series}
            error={content.error}
            challenges={content.catalog.challenges}
            completedChallenges={completedChallenges}
            journey={selectedJourney}
            journeys={content.catalog.journeys}
            loading={content.loading}
            onComplete={(id) => completeChallenge(id)}
            onNavigate={navigate}
            steps={selectedJourney ? stepsByJourney[selectedJourney.id] : undefined}
          />
        ) : null}
        {screen === "studio" ? (
          <WebsiteStudio
            auth={editorialAuth}
            queue={editorialQueue}
            queueError={editorialQueueError}
            queueLoading={editorialQueueLoading}
            onReview={onReview}
            onSignIn={() => onAuthOpenChange(true)}
            onSignOut={onSignOut}
          />
        ) : null}
        {screen === "story" ? (
          <WebsiteStoryReader
            stories={content.catalog.series}
            opened={episodesBySeries}
            error={content.error || (selectedSeries && episodeErrors.has(selectedSeries.id) ? "Episode unavailable" : null)}
            key={route.screen === "story" ? `${route.seriesSlug}-${route.episodeNumber}` : "reader"}
            currentEpisodeNumber={route.screen === "story" ? route.episodeNumber : 1}
            episodes={selectedSeries ? episodesBySeries[selectedSeries.id] : undefined}
            loading={content.loading}
            onNavigate={navigate}
            series={selectedSeries}
          />
        ) : null}
        {screen === "practice" ? (
          <WebsitePractice
            challenge={selectedChallenge}
            complete={Boolean(selectedChallenge && completedChallenges.has(selectedChallenge.id))}
            onComplete={() => { if (selectedChallenge) completeChallenge(selectedChallenge.id); }}
            onDone={() => navigate(featuredJourney ? { screen: "journey", journeySlug: featuredJourney.slug } : { screen: "home" })}
          />
        ) : null}
        {screen === "submission" ? (
          <WebsiteSubmission onDone={() => navigate({ screen: "home" })} />
        ) : null}
      </div>

{allowChoice && (
        <CookieConsentModal
          consent={consent}
          onChoose={(value) => {
            setPreference(value);
            setConsent(value);
          }}
          onNavigate={navigate}
          screen={screen}
        />
      )}
      <SiteFooter onNavigate={navigate} />
      <WebsiteTabBar active={screen} onNavigate={navigate} />

      <WebsiteDialog
        description="We’ll email you one secure sign-in link. No password needed."
        onOpenChange={onAuthOpenChange}
        open={authOpen}
        title="Sign in to Our Honest Days"
      >
        <form className="web-dialog-form" onSubmit={onMagicLink}>
          <label htmlFor="web-magic-email">Email address</label>
          <input
            id="web-magic-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(event) => onEmailChange(event.target.value)}
            placeholder="you@example.com"
          />
          <button className="primary-button clay" type="submit" disabled={authBusy || !email.trim()}>
            {authBusy ? "Sending…" : "Email my Magic Link"}
          </button>
          {authMessage ? <p className="form-message" role="status">{authMessage}</p> : null}
          <p className="privacy-note"><LockClosedIcon /> Your email is used only for account access and essential service messages.</p>
          {!isSupabaseConfigured() ? <p className="demo-note">Authentication is unavailable in this environment.</p> : null}
        </form>
      </WebsiteDialog>

      <WebsiteDialog
        description="This is the final human checkpoint. The action is written to the immutable editorial audit log."
        onOpenChange={onApprovalOpenChange}
        open={approvalOpen}
        title="Approve public release?"
      >
        <div className="approval-sheet">
          <div className="approval-summary">
            <p className="kicker clay-text">Editorial review</p>
            <h3>All required checks are complete</h3>
            <ul>
              <li><CheckCircledIcon /> Contributor consent recorded</li>
              <li><CheckCircledIcon /> Safety and privacy review passed</li>
              <li><CheckCircledIcon /> Theology and citations reviewed</li>
              <li><CheckCircledIcon /> Editor preview approved</li>
            </ul>
          </div>
          <button className="primary-button clay" onClick={onApproval} disabled={approvalBusy}>
            {approvalBusy ? "Recording approval…" : "Approve and publish"}
          </button>
          <button className="secondary-button" onClick={() => onApprovalOpenChange(false)}>Return to review</button>
        </div>
      </WebsiteDialog>
    </div>
  );
}

function WebsiteSubmission({ onDone }: { onDone: () => void }) {
  return (
    <main className="web-page web-container" data-testid="submission-unavailable">
      <div className="web-page-intro"><h1>This page is unavailable.</h1>
        <p>You can still explore all our stories.</p>
        <button className="web-text-button" onClick={onDone}>Return home</button>
      </div>
    </main>
  );
}

function StoryReader() {
  return (
    <MobileScroll className="app-screen well-screen reader-screen">
      <article className="reader-content screen-content" data-testid="story-reader">
        <p className="kicker clay-text">Part 1 of 5 · 8 min read</p>
        <h1>The argument beneath the argument</h1>
        <p className="reader-deck">For years, Maya and Jordan thought conflict was proof they had chosen wrong. Then they learned to listen for the fear underneath the facts.</p>
        <img src="/assets/the-well/hero-learning-to-stay.webp" srcSet="/assets/the-well/hero-learning-to-stay-768.webp 768w, /assets/the-well/hero-learning-to-stay.webp 1430w" sizes="390px" alt="Maya and Jordan sitting together" width={1430} height={895} draggable={false} />
        <p>It started, as these things often do, with a small question carrying too much weight.</p>
        <p>“Did you call them back?” Maya asked from the kitchen. Jordan heard disappointment. Maya heard avoidance. Neither heard what the other was trying to protect.</p>
        <blockquote>“We kept defending our intentions while the other person was describing the impact.”</blockquote>
        <p>The shift was not dramatic. They began with one practice: before answering, name what you think the other person is feeling—and ask if you are right.</p>
        <div className="reader-reflection">
          <p className="kicker moss">Pause and reflect</p>
          <h2>What do you defend before you fully understand?</h2>
          <p>You do not need to solve it now. Just notice.</p>
        </div>
        <button className="primary-button clay">Continue to Part 2 <ArrowRightIcon /></button>
      </article>
    </MobileScroll>
  );
}

function PracticeScreen({ complete, onComplete, onDone }: { complete: boolean; onComplete: () => void; onDone: () => void }) {
  return (
    <MobileScroll className="app-screen well-screen">
      <main className="practice-screen-content screen-content" data-testid="practice-screen">
        <p className="kicker moss">Today · 6 minutes</p>
        <h1>Listen for what is underneath</h1>
        <p className="practice-lede">Presence grows when curiosity arrives before correction.</p>
        <ol className="practice-steps">
          <li><span>1</span><p><strong>Settle</strong>Take three slow breaths. Release the need to prepare your answer.</p></li>
          <li><span>2</span><p><strong>Ask</strong>“What feels most important for me to understand?”</p></li>
          <li><span>3</span><p><strong>Reflect</strong>Say back what you heard, without defending or solving.</p></li>
        </ol>
        <div className="scripture-note">
          <p>“Everyone should be quick to listen, slow to speak…”</p>
          <span>James 1:19 · NIV</span>
        </div>
        <button className="primary-button clay" onClick={complete ? onDone : onComplete}>
          {complete ? <><CheckCircledIcon /> Done for today</> : <>Complete practice · +20 points</>}
        </button>
      </main>
    </MobileScroll>
  );
}

function ScreenHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="screen-header-inner">
      <button className="icon-button" onClick={onBack} aria-label="Go back"><ArrowLeftIcon /></button>
      <strong>{title}</strong>
      <span aria-hidden="true" />
    </div>
  );
}

function BottomNav({ current, onNavigate }: { current: RootScreen; onNavigate: (screen: RootScreen) => void }) {
  const keyboard = useKeyboard();
  const items: Array<{ id: RootScreen; label: string; icon: ReactNode }> = [
    { id: "home", label: "Home", icon: <HomeIcon /> },
    { id: "stories", label: "Stories", icon: <ReaderIcon /> },
    { id: "journey", label: "Journey", icon: <SewingPinIcon /> },
    { id: "studio", label: "Studio", icon: <DashboardIcon /> },
  ];

  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      {items.map((item) => (
        <button
          key={item.id}
          className={current === item.id ? "active" : ""}
          onClick={(event) => {
            keyboard.hide();
            onNavigate(item.id);
            event.currentTarget.blur();
          }}
        >
          {item.icon}<span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}

function PageIntro({ kicker, title, body }: { kicker: string; title: string; body: string }) {
  return (
    <header className="page-intro">
      <p className="kicker clay-text">{kicker}</p>
      <h1>{title}</h1>
      <p>{body}</p>
    </header>
  );
}

function AgentRow({ name, state, detail }: { name: string; state: string; detail: string }) {
  return (
    <div className="agent-row">
      <span className="agent-icon"><LightningBoltIcon /></span>
      <p><strong>{name}</strong><small>{detail}</small></p>
      <em>{state}</em>
    </div>
  );
}
