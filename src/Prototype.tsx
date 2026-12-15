import { ReaderGate } from "./ReaderGate";
import { configured, readingSession, preference, setPreference, watchPreference, pauseAnalytics, track, visit } from "./lib/analytics";
import { useLayoutEffect, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/dm-serif-display/latin-400.css";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircledIcon,
  Cross2Icon,
  DashboardIcon,
  HamburgerMenuIcon,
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
} from "./mobile";
import {
  isSupabaseConfigured,
  loadEditorialAuthState,
  requestMagicLink,
  signOut,
  subscribeToAuthChanges,
  type EditorialAuthState,
} from "./lib/supabase";
import {
  loadEditorialQueue,
  loadEditorialEpisode,
  loadEditorialWorkspace,
  publishEditorialItem,
  requestContentFactoryDraft,
  saveChallenge,
  saveEpisode,
  saveJourney,
  saveJourneyStep,
  saveSeries,
  transitionEditorialItem,
  type ContentStatus,
  type EditorialChallenge,
  type EditorialEntity,
  type EditorialEpisode,
  type EditorialJourney,
  type EditorialJourneyStep,
  type EditorialQueueItem,
  type EditorialSeries,
  type EditorialWorkspace,
} from "./lib/editorial";
import {
  getPublicContentRepository,
  type PublicChallenge,
  type PublicContentCatalog,
  type PublicContentRepository,
  type PublicJourney,
  type PublicJourneyStep,
  type PublicStoryEpisode,
  type PublicStorySeries,
} from "./lib/public-content";
import { demoChallenges, demoEpisodes, demoJourneys, demoJourneySteps, demoPublicContentRepository, demoSeries } from "./lib/public-content-fixtures";

type RootScreen = "home" | "stories" | "journey" | "studio";
type WebsiteScreen = RootScreen | "story" | "practice" | "submission" | "about" | "privacy" | "missing";
type PrototypeMode = "website" | "device";

type WebsiteRoute =
  | { screen: "home" }
  | { screen: "stories"; room?: string }
  | { screen: "about" }
  | { screen: "privacy" }
  | { screen: "missing" }
  | { screen: "story"; seriesSlug: string; episodeNumber: number }
  | { screen: "journey"; journeySlug?: string }
  | { screen: "practice"; challengeSlug: string }
  | { screen: "studio" }
  | { screen: "submission" };

type PublicContentState = {
  catalog: PublicContentCatalog;
  loading: boolean;
  error: string | null;
};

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

export default function Prototype({ mode = "device" }: { mode?: PrototypeMode }) {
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
  const [practiceComplete, setPracticeComplete] = useState(false);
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

type ResponsiveWebsiteProps = {
  approvalBusy: boolean;
  approvalOpen: boolean;
  authBusy: boolean;
  editorialAuth: EditorialAuthState;
  editorialQueue: EditorialQueueItem[];
  editorialQueueError: string;
  editorialQueueLoading: boolean;
  authMessage: string;
  authOpen: boolean;
  email: string;
  onApproval: () => void;
  onApprovalOpenChange: (open: boolean) => void;
  onAuthOpenChange: (open: boolean) => void;
  onEmailChange: (email: string) => void;
  onMagicLink: (event: FormEvent) => void;
  onReview: (item: EditorialQueueItem) => void;
  onSignOut: () => void;
};

const rooms = [
  { id: "marriage", name: "The Marriage Room", accent: "clay", number: "01",
    description: "For the moments when you miss the person sitting beside you.",
    topics: /conflict|marriage|intimacy|cheating|conversation|closeness|betrayal/i },
  { id: "becoming", name: "The Becoming Room", accent: "marigold", number: "02",
    description: "For finding your footing when life changes shape.",
    topics: /begin|grief|identity|purpose|loss|growth/i },
  { id: "connection", name: "The Connection Room", accent: "mineral", number: "03",
    description: "For learning how to stay close and when to step back.",
    topics: /boundar|distance|repair|belong|connection|friendship/i },
  { id: "faith", name: "The Faith Room", accent: "moss", number: "04",
    description: "For the questions you still carry after you pray.",
    topics: /faith|grace|prayer|forgive|scripture|Christian/i },
];

type Navigate = (route: WebsiteRoute) => void;

function storyPath(story: PublicStorySeries, episodeNumber = 1): WebsiteRoute {
  return { screen: "story", seriesSlug: story.slug, episodeNumber };
}

function routeHref(route: WebsiteRoute) {
  const params = new URLSearchParams();
  if (route.screen === "stories" && route.room) params.set("room", route.room);
  if (isLocalDemoRequested()) params.set("content", "demo");
  return websiteRoutePath(route) + (params.size ? "?" + params : "");
}

function RouteLink({ to, navigate, children, ...props }: {
  to: WebsiteRoute; navigate: Navigate; children: ReactNode; className?: string;
  "aria-current"?: "page"; "aria-label"?: string;
}) {
  return <a {...props} href={routeHref(to)} onClick={(event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
    event.preventDefault();
    if (props.className === "related-reading" && to.screen === "story") track("read_next");
    navigate(to);
  }}>{children}</a>;
}

const privacyEmail = "privacy@ourhonestdays.com";
const editorialEmail = "hello@ourhonestdays.com";
const conversationSlugs = ["when-a-hard-conversation-needs-more-grace", "when-conflict-becomes-the-only-language-you-share"];
const defaultImage = "/assets/the-well/hero-learning-to-stay.webp";

function cover(story: PublicStorySeries) {
  return story.coverUrl ?? (story.slug === "the-courage-to-begin-again" ? "/assets/the-well/story-grace-in-the-quiet.webp" : defaultImage);
}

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

function CopyLink({ path, label }: { path: string; label: string }) {
  const [message, setMessage] = useState("");
  const link = "https://ourhonestdays.com" + path;
  return <div className="copy-link"><button type="button" className="web-text-button" onClick={async () => {
    try { await navigator.clipboard.writeText(link); track(path === "/feed.xml" ? "copy_feed_link" : "copy_story_link"); setMessage("Link copied"); }
    catch { setMessage(link); }
  }}>{label}</button>{message && <span role="status">{message}</span>}</div>;
}

const emptyCatalog: PublicContentCatalog = { series: [], challenges: [], journeys: [] };

function publicCoverSources(url: string) {
  if (url === "/assets/the-well/hero-learning-to-stay.webp") return "/assets/the-well/hero-learning-to-stay-768.webp 768w, /assets/the-well/hero-learning-to-stay.webp 1430w";
  if (url === "/assets/the-well/story-grace-in-the-quiet.webp") return "/assets/the-well/story-grace-in-the-quiet-640.webp 640w, /assets/the-well/story-grace-in-the-quiet.webp 960w";
  if (url.startsWith("/assets/the-well/stories/") && url.endsWith(".jpg")) {
    return `${url.slice(0, -4)}-640.jpg 640w, ${url} 1440w`;
  }
  return undefined;
}

function isLocalDemoRequested() {
  const localHost = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  return localHost && new URLSearchParams(window.location.search).get("content") === "demo";
}

function readWebsiteRoute(): WebsiteRoute {
  let parts: string[];
  try { parts = window.location.pathname.split("/").filter(Boolean).map(decodeURIComponent); }
  catch { return { screen: "missing" }; }
  if (!parts.length) return { screen: "home" };
  if (parts.length === 4 && parts[0] === "stories" && parts[2] === "episodes" && /^[1-9]\d{0,5}$/.test(parts[3])) {
    return { screen: "story", seriesSlug: parts[1], episodeNumber: Number(parts[3]) };
  }
  if (parts[0] === "stories" && parts.length === 1) {
    const id = new URLSearchParams(window.location.search).get("room");
    return { screen: "stories", room: rooms.find(room => room.id === id)?.id };
  }
  if (parts[0] === "journeys" && parts.length <= 2) return { screen: "journey", journeySlug: parts[1] };
  if (parts[0] === "challenges" && parts.length === 2) return { screen: "practice", challengeSlug: parts[1] };
  if (parts.length === 1 && parts[0] === "studio") return { screen: "studio" };
  if (parts.length === 1 && parts[0] === "about") return { screen: "about" };
  if (parts.length === 1 && parts[0] === "privacy") return { screen: "privacy" };
  if (parts.length === 1 && parts[0] === "share") return { screen: "submission" };
  return { screen: "missing" };
}

function websiteRoutePath(route: WebsiteRoute) {
  if (route.screen === "about") return "/about";
  if (route.screen === "privacy") return "/privacy";
  if (route.screen === "stories") return "/stories";
  if (route.screen === "story") return `/stories/${encodeURIComponent(route.seriesSlug)}/episodes/${route.episodeNumber}`;
  if (route.screen === "journey") return route.journeySlug ? `/journeys/${encodeURIComponent(route.journeySlug)}` : "/journeys";
  if (route.screen === "practice") return `/challenges/${encodeURIComponent(route.challengeSlug)}`;
  if (route.screen === "studio") return "/studio";
  if (route.screen === "submission") return "/share";
  return "/";
}

function routeScreen(route: WebsiteRoute): WebsiteScreen {
  return route.screen;
}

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
    const ready = screen === "home" || screen === "stories" || (route.screen === "journey" && (!route.journeySlug || selectedJourney)) || (selectedEpisode && !selectedEpisode.locked) || selectedChallenge;
    visit(allowChoice && ready ? screen : null, websiteRoutePath(route));
  }, [allowChoice, consent, route, screen, selectedEpisode, selectedJourney, selectedChallenge]);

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
      ? "Try a five-minute listening practice and two readings about difficult conversations."
      : "Read Christian stories about relationships, grief, forgiveness and beginning again, with space to reflect in private.");
    const image = selectedSeries ? cover(selectedSeries) : content.catalog.series[0] ? cover(content.catalog.series[0]) : defaultImage;
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:image"]')?.setAttribute("content", new URL(image, canonical).href);
    document.querySelector('meta[property="og:type"]')?.setAttribute("content", selectedEpisode ? "article" : "website");
    document.title = names[screen];
    document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute("href", canonical);
    document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.setAttribute("content", names[screen]);
    document.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.setAttribute("content", canonical);
  }, [content.catalog.series, demoMode, route, screen, selectedChallenge, selectedEpisode, selectedJourney, selectedSeries]);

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

function SiteHeader({
  active,
  auth,
  menuOpen,
  onMenuChange,
  onNavigate,
  onSignIn,
  onSignOut,
}: {
  active: WebsiteScreen;
  auth: EditorialAuthState;
  menuOpen: boolean;
  onMenuChange: (open: boolean) => void;
  onNavigate: (route: WebsiteRoute) => void;
  onSignIn: () => void;
  onSignOut: () => void;
}) {
  const navigation = [
    { id: "home" as const, label: "Discover", route: { screen: "home" } as WebsiteRoute },
    { id: "stories" as const, label: "Stories", route: { screen: "stories" } as WebsiteRoute },
    { id: "journey" as const, label: "Journeys", route: { screen: "journey" } as WebsiteRoute },
    ...(auth.status === "authorized" ? [{ id: "studio" as const, label: "Studio", route: { screen: "studio" } as WebsiteRoute }] : []),
  ];
  const signedIn = auth.status === "authorized" || auth.status === "unauthorized";
  const checkingAccess = auth.status === "loading";
  const authLabel = checkingAccess ? "Checking access…" : signedIn ? "Sign out" : "Sign in";
  const handleAuthAction = signedIn ? onSignOut : onSignIn;

  return (
    <header className="web-header">
      <div className="web-container web-header-inner">
        <RouteLink className="web-brand" to={{ screen: "home" }} navigate={onNavigate}>
          <Sunrise /><span>OUR HONEST DAYS</span>
        </RouteLink>
        <nav className="web-nav" aria-label="Primary navigation">
          {navigation.map((item) => {
            const current = active === item.id || (active === "story" && item.id === "stories");
            return <RouteLink key={item.id} className={current ? "active" : undefined} aria-current={current ? "page" : undefined} to={item.route} navigate={onNavigate}>{item.label}</RouteLink>;
          })}
        </nav>
        <div className="web-header-actions">
          {signedIn || active === "studio" ? <button className="web-sign-in" disabled={checkingAccess} onClick={handleAuthAction}><PersonIcon /> {authLabel}</button> :
            <RouteLink className="web-sign-in" to={{ screen: "about" }} navigate={onNavigate}>About us</RouteLink>}
          <button
            className="web-menu-button"
            aria-controls="web-mobile-menu"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            onClick={() => onMenuChange(!menuOpen)}
          >
            {menuOpen ? <Cross2Icon /> : <HamburgerMenuIcon />}
          </button>
        </div>
      </div>
      <nav id="web-mobile-menu" className="web-mobile-menu" data-open={menuOpen ? "true" : "false"} aria-label="Mobile navigation">
        {navigation.map((item) => (
          <RouteLink key={item.id} to={item.route} navigate={onNavigate}>{item.label}</RouteLink>
        ))}
        <RouteLink to={{ screen: "about" }} navigate={onNavigate}>About us</RouteLink>
        {signedIn && <button onClick={handleAuthAction}>{authLabel}</button>}
      </nav>
    </header>
  );
}

function Sunrise() {
  return <svg className="sunrise" width="36" height="28" viewBox="0 0 42 32" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M2 25h38M8 30h26" /><path d="M10 24a11 11 0 0 1 22 0" fill="currentColor" />
    <path d="M21 2v6m-10-4 3 6M3 11l5 4M31 4l-3 6m11 1-5 4" />
  </svg>;
}
function CookieConsentModal({
  consent,
  onChoose,
  onNavigate,
  screen,
}: {
  consent: string | null | undefined;
  onChoose: (value: "allow" | "decline") => void;
  onNavigate: Navigate;
  screen: WebsiteScreen;
}) {
  const [manualOpen, setManualOpen] = useState(false);
  const hasChosen = consent === "allow" || consent === "decline";
  const open = manualOpen || (!hasChosen && screen !== "privacy");

  useEffect(() => {
    if (!open) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [open]);

  return (
    <>
      <div className="web-container analytics-choice">
        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
          <button
            type="button"
            className="web-text-button"
            onClick={() => setManualOpen(true)}
          >
            Cookie preferences
          </button>
          <span role="status">
            {consent === "allow" ? "Analytics on" : "Analytics off"}
          </span>
        </div>
      </div>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ohd-cookie-heading"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(17, 24, 39, 0.48)",
            backdropFilter: "blur(2px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 9999,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "520px",
              padding: "24px 26px",
              backgroundColor: "#fbf9f5",
              border: "1px solid #ddd6ca",
              borderRadius: "14px",
              boxShadow: "0 20px 40px rgba(28, 25, 23, 0.18)",
              color: "#1f2937",
            }}
          >
            <h2
              id="ohd-cookie-heading"
              style={{
                margin: "0 0 8px 0",
                fontSize: "18px",
                fontWeight: 600,
                lineHeight: 1.35,
                color: "#111827",
              }}
            >
              Respecting your quiet space
            </h2>
            <p
              style={{
                margin: "0 0 20px 0",
                fontSize: "14px",
                lineHeight: 1.6,
                color: "#374151",
              }}
            >
              We keep essential storage on so your account stays signed in and
              your preference is saved. If you don&rsquo;t mind, we also use
              Google Analytics to understand which stories connect with
              readers&mdash;we don&rsquo;t collect your search text or private
              reflections. Full details are in our{" "}
              <span style={{ color: "#1d4ed8" }}>
                <RouteLink
                  className="web-text-button"
                  to={{ screen: "privacy" }}
                  navigate={onNavigate}
                >
                  Privacy &amp; Cookie Policy
                </RouteLink>
              </span>
              .
            </p>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => {
                  onChoose("decline");
                  setManualOpen(false);
                }}
                style={{
                  flex: "1 1 160px",
                  padding: "11px 16px",
                  fontSize: "14px",
                  fontWeight: 600,
                  lineHeight: 1.2,
                  borderRadius: "8px",
                  cursor: "pointer",
                  backgroundColor: "#e5e7eb",
                  color: "#111827",
                  border: "1px solid #9ca3af",
                }}
              >
                Decline optional
              </button>
              <button
                type="button"
                onClick={() => {
                  onChoose("allow");
                  setManualOpen(false);
                }}
                style={{
                  flex: "1 1 160px",
                  padding: "11px 16px",
                  fontSize: "14px",
                  fontWeight: 600,
                  lineHeight: 1.2,
                  borderRadius: "8px",
                  cursor: "pointer",
                  backgroundColor: "#1d4ed8",
                  color: "#ffffff",
                  border: "1px solid #1d4ed8",
                }}
              >
                Allow analytics
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
function WebsiteHome({ catalog, error, loading, onNavigate, practiceComplete }: {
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

function PublicContentEmptyState({ compact = false, error, loading, onBrowse }: { compact?: boolean; error: string | null; loading: boolean; onBrowse?: () => void }) {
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

function WebsiteStories({ catalog, error, loading, onNavigate, roomId }: { catalog: PublicContentCatalog; error: string | null; loading: boolean; onNavigate: Navigate; roomId?: string }) {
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

function WebsiteStoryReader({ currentEpisodeNumber, episodes, loading, onNavigate, series, stories, opened, error }: {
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

function WebsiteJourney({ series, error, challenges, completedChallenges, journey, journeys, loading, onComplete, onNavigate, steps }: {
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
          const reading = series.find(item => step.description.startsWith("Read " + item.title + "."));
          const description = reading ? <>
            Read <RouteLink to={storyPath(reading)} navigate={onNavigate}>{reading.title}</RouteLink>
            {step.description.slice(5 + reading.title.length)}
          </> : step.description;
          return <JourneyStep key={step.id} number={String(step.stepNumber).padStart(2, "0")} title={step.title} description={description} state={step.challengeId && completedChallenges.has(step.challengeId) ? "done" : index === 0 ? "current" : "upcoming"} />;
        })}</ol> : <p role="status">Loading the journey steps…</p>}
      </div>
      {firstChallenge ? <section className="web-today-card"><div><p className="kicker moss">Suggested practice · {firstChallenge.estimatedMinutes} minutes</p><h2>{firstChallenge.title}</h2><p>{firstChallenge.prompt}</p></div><button className="secondary-button" onClick={() => onComplete(firstChallenge.id)} aria-pressed={complete}>{complete ? <CheckCircledIcon /> : <LightningBoltIcon />}{complete ? "Completed for this session" : "Mark complete"}</button></section> : null}
    </main>
  );
}

function WebsiteStudio({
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
        ? `This signed-in account has the ${auth.role} role, which does not include editorial access.`
        : auth.status === "error"
          ? auth.message
          : auth.message ?? "Sign in with an approved editor or administrator account to continue.";

    return (
      <main className="web-page web-container" data-testid="studio-screen">
        <div className="web-page-intro"><p className="kicker mineral">Editorial studio</p><h1>Editorial access is protected.</h1><p>{message}</p></div>
        <section className="web-studio-access" aria-live="polite">
          <LockClosedIcon />
          <div><h2>Sign in to your workspace.</h2><p>This space is for the Our Honest Days editorial team.</p></div>
          {auth.status === "loading" ? <p role="status">Checking access…</p> : null}
          {auth.status === "unauthorized" ? <button className="secondary-button" onClick={onSignOut}>Sign out</button> : null}
          {auth.status === "signed_out" || auth.status === "error" ? <button className="primary-button clay" onClick={onSignIn}><PersonIcon /> Sign in as an editor</button> : null}
        </section>
      </main>
    );
  }

  return (
    <main className="web-page web-container" data-testid="studio-screen">
      <div className="web-page-intro"><p className="kicker mineral">Our Honest Days Studio</p><h1>Manage the story library.</h1><p>Create and revise original work here, then move it through review, approval, and publication without exposing drafts to readers.</p></div>
      <EditorialWorkspaceManager userId={auth.userId} />
      <section className="web-studio-panel web-studio-operations"><div><p className="kicker mineral">Automation status</p><h2>Automated publishing is off.</h2><p className="web-session-note">Manual drafts require an enabled agent budget and an enabled global budget. A human editor reviews each release.</p></div><button className="secondary-button web-studio-login" onClick={onSignOut}>Sign out</button></section>
    </main>
  );
}

type StudioTab = "stories" | "journeys" | "practices" | "history";
type StudioForm =
  | { kind: "series"; item?: EditorialSeries }
  | { kind: "episode"; item?: EditorialEpisode; parentId?: string }
  | { kind: "journey"; item?: EditorialJourney }
  | { kind: "step"; item?: EditorialJourneyStep; parentId?: string }
  | { kind: "challenge"; item?: EditorialChallenge };

function EditorialWorkspaceManager({ userId }: { userId: string }) {
  const [workspace, setWorkspace] = useState<EditorialWorkspace | null>(null);
  const [tab, setTab] = useState<StudioTab>("stories");
  const [form, setForm] = useState<StudioForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [agentBrief, setAgentBrief] = useState("A difficult conversation in a long marriage: show how honesty, respect, faith, and safety can coexist without presenting the story as a real reader testimony.");
  const [agentBusy, setAgentBusy] = useState(false);

  const refresh = async () => {
    setError("");
    try {
      setWorkspace(await loadEditorialWorkspace());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The editorial workspace could not be loaded.");
    }
  };

  useEffect(() => { void refresh(); }, []);

  const transition = async (entity: EditorialEntity, id: string, from: ContentStatus, to: ContentStatus) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await transitionEditorialItem(entity, id, from, to);
      setMessage(to === "published" ? "Published after human approval." : `Moved to ${statusLabel(to).toLowerCase()}.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The lifecycle change failed.");
    } finally {
      setBusy(false);
    }
  };

  const openEpisodeEditor = async (episode: EditorialEpisode) => {
    setBusy(true);
    setError("");
    try {
      setForm({ kind: "episode", item: await loadEditorialEpisode(episode.id) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The full episode draft could not be loaded.");
    } finally {
      setBusy(false);
    }
  };

  if (!workspace && !error) return <section className="web-studio-panel"><p role="status">Loading the protected editorial workspace…</p></section>;

  return (
    <section className="web-studio-workspace" aria-busy={busy}>
      <div className="web-studio-tabs" role="tablist" aria-label="Editorial content types">
        {(["stories", "journeys", "practices", "history"] as StudioTab[]).map((item) => <button key={item} role="tab" aria-selected={tab === item} className={tab === item ? "active" : ""} onClick={() => { setTab(item); setForm(null); }}>{item === "practices" ? "Practices" : item[0].toUpperCase() + item.slice(1)}</button>)}
      </div>
      {message ? <p className="studio-message" role="status">{message}</p> : null}
      {error ? <p className="form-message studio-error" role="alert">{error} <button type="button" className="web-text-button" onClick={() => void refresh()}>Try again</button></p> : null}

      {workspace && tab === "stories" ? <div className="web-studio-section">
        <section className="studio-agent-control" aria-busy={agentBusy}>
          <div><p className="kicker mineral">Human-supervised assistance</p><h2>Content Factory</h2><p>Draft a private story with at least 2,000 words before the reflection questions. The result is labeled as generated content and cannot bypass review, approval, or publication controls.</p></div>
          <label>Editorial brief<textarea value={agentBrief} maxLength={4000} rows={5} onChange={(event) => setAgentBrief(event.target.value)} /></label>
          <div className="studio-agent-actions"><button className="primary-button clay" disabled={agentBusy || !workspace.contentFactoryEnabled || agentBrief.trim().length < 40} onClick={async () => { setAgentBusy(true); setError(""); setMessage(""); try { const result = await requestContentFactoryDraft(agentBrief); setMessage(`Private agent draft created. Run ${result.run_id.slice(0, 8)} is ready for human review.`); await refresh(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Content Factory could not run."); } finally { setAgentBusy(false); } }}>{agentBusy ? "Creating private draft…" : "Create private draft"}</button><span>{workspace.contentFactoryEnabled ? "A manual run requires available global and agent budgets." : "Manual generation is paused. You can still write and edit privately."}</span></div>
          {workspace.agentRuns.length ? <details className="studio-agent-runs"><summary>Recent agent runs</summary><ol>{workspace.agentRuns.slice(0, 5).map((run) => <li key={run.id}><div><strong>{run.agent.replaceAll("_", " ")} · {run.status}</strong><small>{new Date(run.createdAt).toLocaleString()} · {run.model ?? "No model"}{run.actualCostUsd === null ? "" : ` · $${run.actualCostUsd.toFixed(4)}`}</small></div><span>{run.errorMessage ? run.errorMessage.replaceAll("_", " ") : `${run.inputTokens ?? 0} input / ${run.outputTokens ?? 0} output tokens`}</span>{run.knowledgeCitations.length ? <small>{run.knowledgeCitations.length} approved source citation{run.knowledgeCitations.length === 1 ? "" : "s"}</small> : null}</li>)}</ol></details> : null}
        </section>
        <StudioSectionHeading title="Stories and episodes" description="Draft privately, review carefully, and publish each series and episode through the database gate." action="New story" onAction={() => setForm({ kind: "series" })} />
        {workspace.series.length === 0 ? <StudioEmpty text="No stories have been created yet." /> : workspace.series.map((series) => <article className="studio-content-card" key={series.id}>
          <div className="studio-content-heading"><div><span className={`status ${series.status === "published" ? "published" : series.status === "in_review" ? "review" : "draft"}`}>{statusLabel(series.status)}</span><h3>{series.title}</h3><p>{series.summary}</p></div><LifecycleControls busy={busy} entity="story_series" id={series.id} status={series.status} onTransition={transition} /></div>
          <div className="studio-card-actions">{series.status === "draft" ? <button className="secondary-button" onClick={() => setForm({ kind: "series", item: series })}>Edit story</button> : null}<button className="secondary-button" onClick={() => setForm({ kind: "episode", parentId: series.id })}>Add episode</button>{series.status !== "published" ? <details className="studio-preview"><summary>Secure preview</summary><blockquote>{series.featuredQuote ?? series.summary}</blockquote></details> : null}</div>
          <div className="studio-subitems">{workspace.episodes.filter((episode) => episode.seriesId === series.id).map((episode) => <div className="studio-subitem" key={episode.id}><div><small>Episode {episode.episodeNumber} · {statusLabel(episode.status)}</small><strong>{episode.title}</strong><span>{episode.excerpt}</span></div><div>{episode.status === "draft" ? <button className="web-text-button" disabled={busy} onClick={() => void openEpisodeEditor(episode)}>Edit</button> : null}<LifecycleControls compact busy={busy} entity="story_episodes" id={episode.id} status={episode.status} onTransition={transition} /></div></div>)}</div>
        </article>)}
      </div> : null}

      {workspace && tab === "journeys" ? <div className="web-studio-section">
        <StudioSectionHeading title="Guided journeys" description="Journey steps stay editable only while their parent journey is a draft." action="New journey" onAction={() => setForm({ kind: "journey" })} />
        {workspace.journeys.length === 0 ? <StudioEmpty text="No journeys have been created yet." /> : workspace.journeys.map((journey) => <article className="studio-content-card" key={journey.id}><div className="studio-content-heading"><div><span className="status draft">{statusLabel(journey.status)}</span><h3>{journey.title}</h3><p>{journey.summary}</p></div><LifecycleControls busy={busy} entity="journeys" id={journey.id} status={journey.status} onTransition={transition} /></div><div className="studio-card-actions">{journey.status === "draft" ? <><button className="secondary-button" onClick={() => setForm({ kind: "journey", item: journey })}>Edit journey</button><button className="secondary-button" onClick={() => setForm({ kind: "step", parentId: journey.id })}>Add step</button></> : null}</div><div className="studio-subitems">{workspace.steps.filter((step) => step.journeyId === journey.id).map((step) => <div className="studio-subitem" key={step.id}><div><small>Step {step.stepNumber}</small><strong>{step.title}</strong><span>{step.description}</span></div>{journey.status === "draft" ? <button className="web-text-button" onClick={() => setForm({ kind: "step", item: step })}>Edit</button> : null}</div>)}</div></article>)}
      </div> : null}

      {workspace && tab === "practices" ? <div className="web-studio-section">
        <StudioSectionHeading title="Practices and challenges" description="Keep points and levels quiet while the reflection prompt remains the focus." action="New practice" onAction={() => setForm({ kind: "challenge" })} />
        {workspace.challenges.length === 0 ? <StudioEmpty text="No practices have been created yet." /> : workspace.challenges.map((challenge) => <article className="studio-content-card" key={challenge.id}><div className="studio-content-heading"><div><span className="status draft">{statusLabel(challenge.status)}</span><h3>{challenge.title}</h3><p>{challenge.prompt}</p><small>{challenge.estimatedMinutes} minutes · Level {challenge.levelRequired} · {challenge.pointsReward} points</small></div><LifecycleControls busy={busy} entity="challenges" id={challenge.id} status={challenge.status} onTransition={transition} /></div>{challenge.status === "draft" ? <button className="secondary-button" onClick={() => setForm({ kind: "challenge", item: challenge })}>Edit practice</button> : null}</article>)}
      </div> : null}

      {workspace && tab === "history" ? <div className="web-studio-section"><StudioSectionHeading title="Publication history" description="Recent status changes recorded by the database audit trail." />{workspace.audit.length === 0 ? <StudioEmpty text="No publication history has been recorded yet." /> : <ol className="studio-audit-list">{workspace.audit.map((item) => <li key={item.id}><span>{item.entityTable.replaceAll("_", " ")}</span><strong>{item.oldStatus ? statusLabel(item.oldStatus) : "Created"} → {item.newStatus ? statusLabel(item.newStatus) : item.action}</strong><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></li>)}</ol>}</div> : null}

      {workspace && form ? <StudioEditorForm form={form} userId={userId} workspace={workspace} onCancel={() => setForm(null)} onSaved={async () => { setForm(null); setMessage("Draft saved securely."); await refresh(); }} /> : null}
    </section>
  );
}

function StudioSectionHeading({ action, description, onAction, title }: { action?: string; description: string; onAction?: () => void; title: string }) {
  return <div className="studio-section-heading"><div><h2>{title}</h2><p>{description}</p></div>{action && onAction ? <button className="primary-button clay" onClick={onAction}>{action}</button> : null}</div>;
}

function StudioEmpty({ text }: { text: string }) {
  return <p className="studio-empty">{text}</p>;
}

function statusLabel(status: ContentStatus) {
  return status === "in_review" ? "In review" : status[0].toUpperCase() + status.slice(1);
}

function LifecycleControls({ busy, compact = false, entity, id, onTransition, status }: { busy: boolean; compact?: boolean; entity: EditorialEntity; id: string; onTransition: (entity: EditorialEntity, id: string, from: ContentStatus, to: ContentStatus) => Promise<void>; status: ContentStatus }) {
  const action = (to: ContentStatus, label: string) => <button disabled={busy} className={compact ? "web-text-button" : "secondary-button"} onClick={() => void onTransition(entity, id, status, to)}>{label}</button>;
  if (status === "draft") return <div className="studio-lifecycle">{action("in_review", "Submit for review")}</div>;
  if (status === "in_review") return <div className="studio-lifecycle">{action("draft", "Request changes")}{action("approved", "Approve")}</div>;
  if (status === "approved") return <div className="studio-lifecycle">{action("draft", "Return to draft")}<details className="studio-confirm"><summary>Publish</summary><p>This makes the item public immediately.</p><button disabled={busy} className="primary-button clay" onClick={() => void onTransition(entity, id, status, "published")}>Confirm publication</button></details></div>;
  if (status === "published") return <div className="studio-lifecycle"><details className="studio-confirm"><summary>Unpublish</summary><p>The public item will be archived.</p><button disabled={busy} className="secondary-button" onClick={() => void onTransition(entity, id, status, "archived")}>Confirm unpublish</button></details></div>;
  return <div className="studio-lifecycle">{action("draft", "Reopen as draft")}</div>;
}

function initialStudioValues(form: StudioForm): Record<string, string> {
  if (form.kind === "series") return { title: form.item?.title ?? "", slug: form.item?.slug ?? "", summary: form.item?.summary ?? "", featuredQuote: form.item?.featuredQuote ?? "", coverUrl: form.item?.coverUrl ?? "", sensitiveTopics: form.item?.sensitiveTopics.join(", ") ?? "" };
  if (form.kind === "episode") return { seriesId: form.item?.seriesId ?? form.parentId ?? "", episodeNumber: String(form.item?.episodeNumber ?? 1), title: form.item?.title ?? "", excerpt: form.item?.excerpt ?? "", body: form.item?.body ?? "", readingMinutes: String(form.item?.readingMinutes ?? 6) };
  if (form.kind === "journey") return { title: form.item?.title ?? "", slug: form.item?.slug ?? "", summary: form.item?.summary ?? "", durationDays: String(form.item?.durationDays ?? 7) };
  if (form.kind === "step") return { journeyId: form.item?.journeyId ?? form.parentId ?? "", stepNumber: String(form.item?.stepNumber ?? 1), title: form.item?.title ?? "", description: form.item?.description ?? "", challengeId: form.item?.challengeId ?? "" };
  return { title: form.item?.title ?? "", slug: form.item?.slug ?? "", prompt: form.item?.prompt ?? "", scriptureReference: form.item?.scriptureReference ?? "", estimatedMinutes: String(form.item?.estimatedMinutes ?? 6), levelRequired: String(form.item?.levelRequired ?? 1), pointsReward: String(form.item?.pointsReward ?? 20) };
}

function StudioEditorForm({ form, onCancel, onSaved, userId, workspace }: { form: StudioForm; onCancel: () => void; onSaved: () => Promise<void>; userId: string; workspace: EditorialWorkspace }) {
  const [values, setValues] = useState<Record<string, string>>(() => initialStudioValues(form));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = `${form.item ? "Edit" : "Create"} ${form.kind === "series" ? "story" : form.kind === "challenge" ? "practice" : form.kind}`;
  const field = (name: string, label: string, options: { min?: number; type?: string; placeholder?: string; required?: boolean } = {}) => <label>{label}<input required={options.required ?? true} min={options.min} minLength={options.type === "number" ? undefined : options.min} type={options.type ?? "text"} value={values[name] ?? ""} placeholder={options.placeholder} onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))} /></label>;
  const area = (name: string, label: string, minLength = 1, required = true) => <label>{label}<textarea required={required} minLength={minLength} value={values[name] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))} /></label>;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (form.kind === "series") await saveSeries({ title: values.title, slug: values.slug, summary: values.summary, featuredQuote: values.featuredQuote || null, coverUrl: values.coverUrl || null, sensitiveTopics: values.sensitiveTopics.split(",").map((topic) => topic.trim()).filter(Boolean) }, userId, form.item?.id);
      if (form.kind === "episode") await saveEpisode({ seriesId: values.seriesId, episodeNumber: Number(values.episodeNumber), title: values.title, excerpt: values.excerpt, body: values.body, readingMinutes: Number(values.readingMinutes) }, userId, form.item?.id);
      if (form.kind === "journey") await saveJourney({ title: values.title, slug: values.slug, summary: values.summary, durationDays: Number(values.durationDays) }, userId, form.item?.id);
      if (form.kind === "step") await saveJourneyStep({ journeyId: values.journeyId, stepNumber: Number(values.stepNumber), title: values.title, description: values.description, challengeId: values.challengeId || null }, form.item?.id);
      if (form.kind === "challenge") await saveChallenge({ title: values.title, slug: values.slug, prompt: values.prompt, scriptureReference: values.scriptureReference || null, estimatedMinutes: Number(values.estimatedMinutes), levelRequired: Number(values.levelRequired), pointsReward: Number(values.pointsReward) }, userId, form.item?.id);
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The draft could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const select = (name: string, label: string, options: { value: string; label: string }[], required = true) => <label>{label}<select required={required} value={values[name] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))}><option value="">Choose one</option>{options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>;

  return <div className="studio-editor-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}><section className="studio-editor" role="dialog" aria-modal="true" aria-labelledby="studio-editor-title"><div className="studio-editor-header"><div><p className="kicker mineral">Protected draft workspace</p><h2 id="studio-editor-title">{title}</h2></div><button aria-label="Close editor" className="dialog-close" onClick={onCancel}><Cross2Icon /></button></div><form onSubmit={submit} className="studio-editor-form">
    {form.kind === "series" ? <>{field("title", "Story title", { min: 3 })}{field("slug", "URL slug", { min: 3, placeholder: "a-clear-short-slug" })}{area("summary", "Summary", 20)}{area("featuredQuote", "Featured quote", 1, false)}{field("coverUrl", "Approved cover image URL", { required: false })}{field("sensitiveTopics", "Sensitive topics, separated by commas", { required: false })}</> : null}
    {form.kind === "episode" ? <>{select("seriesId", "Story series", workspace.series.map((item) => ({ value: item.id, label: item.title })))}<div className="studio-field-row">{field("episodeNumber", "Episode order", { min: 1, type: "number" })}{field("readingMinutes", "Reading minutes", { min: 1, type: "number" })}</div>{field("title", "Episode title", { min: 3 })}{area("excerpt", "Short excerpt", 10)}{area("body", "Episode body", 20)}</> : null}
    {form.kind === "journey" ? <>{field("title", "Journey title", { min: 3 })}{field("slug", "URL slug", { min: 3 })}{area("summary", "Summary", 20)}{field("durationDays", "Duration in days", { min: 1, type: "number" })}</> : null}
    {form.kind === "step" ? <>{select("journeyId", "Journey", workspace.journeys.filter((item) => item.status === "draft").map((item) => ({ value: item.id, label: item.title })))}{field("stepNumber", "Step order", { min: 1, type: "number" })}{field("title", "Step title", { min: 3 })}{area("description", "Step description", 10)}{select("challengeId", "Linked practice (optional)", workspace.challenges.map((item) => ({ value: item.id, label: item.title })), false)}</> : null}
    {form.kind === "challenge" ? <>{field("title", "Practice title", { min: 3 })}{field("slug", "URL slug", { min: 3 })}{area("prompt", "Reflection prompt", 10)}{field("scriptureReference", "Scripture reference", { required: false })}
      <div className="studio-field-row">{field("estimatedMinutes", "Minutes", { min: 1, type: "number" })}{field("levelRequired", "Level", { min: 1, type: "number" })}{field("pointsReward", "Points", { min: 0, type: "number" })}</div></> : null}
    {error ? <p className="form-message" role="alert">{error}</p> : null}<div className="studio-form-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button clay" disabled={busy}>{busy ? "Saving…" : "Save draft"}</button></div>
  </form></section></div>;
}

function EditorialQueueCard({ item, onReview }: { item: EditorialQueueItem; onReview: (item: EditorialQueueItem) => void }) {
  return (
    <article className={`review-item${item.status === "draft" ? " compact" : ""}`}>
      <div className="review-topline"><span className={item.status === "in_review" ? "status review" : "status draft"}>{item.status === "in_review" ? "In review" : "Draft"}</span><span>{item.origin === "agent" ? "Agent draft" : "Human draft"}</span></div>
      <h3>{item.title}</h3>
      <p>{item.summary}</p>
      {item.status === "in_review" ? <button className="primary-button clay" onClick={() => onReview(item)}>Review and approve <ArrowRightIcon /></button> : <p className="web-session-note">Move this draft into review only after consent, safety, and editorial checks are recorded.</p>}
    </article>
  );
}

function WebsitePractice({ challenge, complete, onComplete, onDone }: { challenge: PublicChallenge | undefined; complete: boolean; onComplete: () => void; onDone: () => void }) {
  if (!challenge) return <main className="web-page web-container"><PublicContentEmptyState error={null} loading={false} /></main>;
  return (
    <main className="web-page web-practice" data-testid="practice-screen"><button className="web-back-button" onClick={onDone}><ArrowLeftIcon /> Back to journey</button><div className="web-practice-card"><p className="kicker moss">Practice · {challenge.estimatedMinutes} minutes</p><h1>{challenge.title}</h1><p className="web-practice-lede">Move gently and adapt this prompt to what is safe in your circumstances.</p><div className="web-practice-prompt"><span>01</span><p>{challenge.prompt}</p></div>{challenge.scriptureReference ? <blockquote><span>Read and reflect on this passage in your preferred translation.</span><cite>{challenge.scriptureReference}</cite></blockquote> : null}<p className="web-session-note">This completion is temporary and is not saved to an account.</p><button className="primary-button mineral-button" onClick={complete ? onDone : onComplete}>{complete ? <><CheckCircledIcon /> Done for this session</> : "Complete practice"}</button></div></main>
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

function WebsiteDialog({ children, description, onOpenChange, open, title }: { children: ReactNode; description: string; onOpenChange: (open: boolean) => void; open: boolean; title: string }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="web-dialog-overlay" />
        <Dialog.Content className="web-dialog-content">
          <Dialog.Close className="web-dialog-close" aria-label="Close dialog"><Cross2Icon /></Dialog.Close>
          <Dialog.Title className="web-dialog-title">{title}</Dialog.Title>
          <Dialog.Description className="web-dialog-description">{description}</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function WebsiteTabBar({ active, onNavigate }: { active: WebsiteScreen; onNavigate: (route: WebsiteRoute) => void }) {
  const items = [
    { id: "home" as const, label: "Home", icon: <HomeIcon />, route: { screen: "home" } as WebsiteRoute },
    { id: "stories" as const, label: "Stories", icon: <ReaderIcon />, route: { screen: "stories" } as WebsiteRoute },
    { id: "journey" as const, label: "Journey", icon: <SewingPinIcon />, route: { screen: "journey" } as WebsiteRoute },
    { id: "about" as const, label: "About", icon: <PersonIcon />, route: { screen: "about" } as WebsiteRoute },
  ];
  return <nav className="web-tab-bar" aria-label="Mobile primary navigation">{items.map((item) => {
    const current = item.id === active || (active === "story" && item.id === "stories");
    return <RouteLink className={current ? "active" : undefined} aria-current={current ? "page" : undefined} key={item.id} to={item.route} navigate={onNavigate}>{item.icon}<span>{item.label}</span></RouteLink>;
  })}</nav>;
}

function ReaderAbout({ onNavigate }: { onNavigate: Navigate }) {
  return <main className="web-page web-container reader-info reader-about">
    <div className="web-page-intro"><p className="kicker">About Our Honest Days</p><h1>Room for an honest conversation.</h1></div>
    <p>Perhaps you’ve lain awake beside someone you love, wondering how to begin a conversation you’ve already had a hundred times in your head. Perhaps you still reach for the phone to call someone you miss.</p>
    <p>We write for people living through the quiet, complicated seasons of ordinary life. At <em>Our Honest Days</em>, you’ll find original, character-driven fiction and grounded Christian reflections on marriage, grief, caregiving, church life and starting again.</p>
    <p>We hope you’ll recognise a little of your own life in these stories, feel less alone and find words for the conversations that matter to you.</p>
    <h2>How we work</h2>
    <p>You can read our <RouteLink to={{ screen: "stories" }} navigate={onNavigate}>stories</RouteLink> for free. Our <RouteLink to={{ screen: "journey" }} navigate={onNavigate}>guided reflections</RouteLink> give you questions to sit with on your own or explore with a small group.</p>
    <p>If you’d like to use a story with your church, write to us about printed discussion guides and church licences.</p>
    <h2>Privacy &amp; care</h2>
    <p>We don’t sell your data or save your private reflection answers. <RouteLink to={{ screen: "privacy" }} navigate={onNavigate}>Read our Privacy &amp; Analytics Policy</RouteLink>.</p>
    <p><em>This site offers reflection and education. It cannot provide personal counselling, medical advice, or an emergency response.</em></p>
    <h2>Stay in touch</h2>
    <p><a href={"mailto:" + editorialEmail + "?subject=Join%20the%20free%20story%20list&body=Please%20add%20me%20to%20the%20free%20Our%20Honest%20Days%20email%20list%20for%20new%20stories."}>Join our free email list</a> to hear when we publish a new story. Send the prepared email to request a place on the list. You can also <a href="/feed.xml">follow via RSS</a>.</p>
    <p>For corrections, church enquiries or a note about a story, write to <a href={"mailto:" + editorialEmail}>{editorialEmail}</a>. For corrections, please include the page link and leave out private details about yourself or others.</p>
    <aside className="about-note"><strong>An editorial note</strong><p>We sometimes use AI to help develop a piece. The artwork illustrates the stories. It doesn’t depict the people who write to us.</p></aside>
  </main>;
}

function ReaderPrivacy() {
  return <main className="web-page web-container reader-info">
    <div className="web-page-intro"><p className="kicker">Our Honest Days</p><h1>Privacy &amp; Analytics Policy</h1></div>
    <h2>Reading and privacy</h2>
    <p>You can preview stories without an account. To unlock a full story when prompted, enter the code we send to your email. We save your address, confirmation status, the story you joined from and your weekly email preference. Signing in doesn’t subscribe you. Search text stays on this page. Reflection choices clear when you leave a story and practice progress resets when you reload. We don’t save private answers to a database or sell your data.</p>
    <p>Our website host and Supabase receive technical requests to deliver pages and stories. These may include your IP address and the requested page. If you sign in, Supabase manages your email address and session.</p>
    <h2>Optional analytics</h2>
    <p>If you allow Google Analytics 4, Google receives device and network information to measure reading progress, sharing and visits from our campaigns. Analytics cookies last up to 30 days from your latest visit. We exclude search text, story titles, private answers and contact details.</p>
    <p>Analytics stays off unless you opt in. Where available, you can change your choice at the bottom of the page. We remember your preference in this browser.</p>
    <h2>Email and subscriptions</h2>
    <p>When you email us, we receive your address and message. We only add you to the story list if you ask to join. You can reply to an update or write to hello@ourhonestdays.com to unsubscribe. If you follow via RSS, your feed reader manages that subscription.</p>
    <h2>Privacy requests</h2>
    <p>Email <a href={"mailto:" + privacyEmail}>{privacyEmail}</a> to ask about your information or request a correction or deletion.</p>
  </main>;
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

function SiteFooter({ onNavigate }: { onNavigate: Navigate }) {
  return (
    <footer className="web-footer"><div className="web-container web-footer-grid">
      <div><strong>OUR HONEST DAYS</strong><p>Christian stories for the lives we’re living.</p></div>
      <nav aria-label="Footer navigation">
        <RouteLink navigate={onNavigate} to={{ screen: "stories" }}>Stories</RouteLink>
        <RouteLink navigate={onNavigate} to={{ screen: "journey" }}>Journeys</RouteLink>
        <RouteLink navigate={onNavigate} to={{ screen: "about" }}>About</RouteLink>
        <RouteLink navigate={onNavigate} to={{ screen: "privacy" }}>Privacy &amp; Analytics Policy</RouteLink>
      </nav>
      <div className="web-footer-note"><CopyLink path="/feed.xml" label="Copy RSS link" /></div>
    </div></footer>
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

function JourneyStep({ number, title, description, state }: { number: string; title: string; description: ReactNode; state: "done" | "current" | "upcoming" }) {
  return (
    <li className={`journey-step ${state}`}>
      <span>{state === "done" ? <CheckCircledIcon /> : number}</span>
      <p><strong>{title}</strong><small>{description}</small></p>
    </li>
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
