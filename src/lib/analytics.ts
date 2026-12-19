// No tag on unconfigured builds. Automatic enhanced measurement must be off on the stream.
const id = import.meta.env.VITE_GA4_MEASUREMENT_ID?.trim() || "";
const key = "ohd.analytics.v1";
type Choice = "allow" | "decline";
type Page = "home" | "stories" | "story" | "journey" | "practice";
type Metric = "page_view" | "story_start" | "story_quarter" | "story_half" | "scroll_75" | "read_3min" | "story_end_visible" | "story_engaged" | "read_next" | "share" | "copy_story_link" | "copy_feed_link" | "practice_complete" | "guide_print" | "guide_feedback";
type GAWindow = Window & { dataLayer?: IArguments[]; [k: `ga-disable-${string}`]: boolean };
const host = window as unknown as GAWindow;
const disabled = `ga-disable-${id}` as const;
let current: Page | null = null;
let previous = "";
let loaded = false;
let choice: Choice | null = null;
try {
  const saved = localStorage.getItem(key);
  if (saved === "allow" || saved === "decline") choice = saved;
} catch { /* Session-only choices in restricted browsers. */ }

export function configured() {
  return /^G-[A-Z0-9]{6,16}$/.test(id) && location.hostname === "ourhonestdays.com"
    && !(navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl;
}
export function preference() { return choice; }
const denied = { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" };
function gtag(..._args: unknown[]) {
  (host.dataLayer ??= []).push(arguments);
}
function landing() {
  const q = new URLSearchParams(location.search);
  const source = q.get("utm_source") || "";
  const medium = q.get("utm_medium") || "";
  const creative = q.get("utm_content") || "";
  const valid = (source === "facebook" && medium === "organic_social" && /^s0[1-4]_[ab]$/.test(creative))
    || (source === "whatsapp" && medium === "messaging" && /^s0[1-4]_(?:a|b|wa)$/.test(creative))
    || (source === "email" && medium === "email" && /^(?:s0[1-4]_[ab]|s04_pastor)$/.test(creative));
  if (q.get("utm_campaign") !== "ohd_launch" || !valid) return {};
  return { campaign_source: source, campaign_medium: medium, campaign_name: "ohd_launch", campaign_content: creative, creative_code: creative };
}
const attribution = landing();
function fields(page: Page) {
  return { page_title: page, page_kind: page, page_location: "https://ourhonestdays.com/" + (page === "home" ? "" : page),
    page_referrer: "", ...attribution };
}
function enable(page: Page) {
  host[disabled] = false;
  if (loaded) {
    gtag("set", fields(page));
    return;
  }
  loaded = true;
  gtag("consent", "default", { ...denied, analytics_storage: "granted" });
  gtag("js", new Date());
  gtag("set", fields(page));
  gtag("config", id, {
    send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
    cookie_domain: "none", cookie_prefix: "ohd", cookie_expires: 2592000,
    ...fields(page),
  });
  const script = document.createElement("script");
  script.async = true;
  script.referrerPolicy = "no-referrer";
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
  document.head.appendChild(script);
}
export function pauseAnalytics() {
  current = null;
  previous = "";
  if (loaded) host[disabled] = true;
}
export function setPreference(next: Choice, persist = true) {
  choice = next;
  if (persist) {
    try { localStorage.setItem(key, next); } catch { /* Session-only. */ }
  }
  if (next === "decline") {
    pauseAnalytics();
    if (loaded) gtag("consent", "update", { ...denied, analytics_storage: "denied" });
    for (const part of document.cookie.split(";")) {
      const name = part.split("=")[0].trim();
      if (/^ohd_+ga(?:_|$)/.test(name)) document.cookie = name + "=; Max-Age=0; Path=/; Secure";
    }
  } else if (loaded) {
    gtag("consent", "update", { ...denied, analytics_storage: "granted" });
  }
}
export function watchPreference(update: () => void) {
  const sync = (e: StorageEvent) => {
    if (e.key !== key && e.key !== null) return;
    setPreference(e.newValue === "allow" ? "allow" : "decline", false);
    update();
  };
  window.addEventListener("storage", sync);
  return () => window.removeEventListener("storage", sync);
}
export function track(event: Metric) {
  if (!current || !configured() || choice !== "allow" || host[disabled]) return;
  gtag("event", event, { send_to: id, ...fields(current) });
  if (typeof window.fetch === "function" && ["story_start","story_half","story_end_visible","read_3min","read_next","share"].includes(event)) {
    // Anonymous counters only. Never forward the signed-in session or URL.
    void import("./supabase").then(({ recordReaderTally }) => {
      if (current && choice === "allow" && configured() && !host[disabled]) return recordReaderTally(event, attribution.campaign_source || "other");
    }).catch(() => undefined);
  }
}
export function visit(page: string | null, routeKey: string) {
  if (!configured() || choice !== "allow" || !page || !["home","stories","story","journey","practice"].includes(page)) {
    pauseAnalytics();
    return;
  }
  if (previous === routeKey && current === page) return;
  previous = routeKey; // local deduplication only
  current = page as Page;
  enable(current);
  track("page_view");
  if (page === "story") track("story_start");
}

// One counter per mounted episode. Pausing never adds background time.
export function readingSession() {
  let seconds = 0;
  let milestone = 0;
  const marks = ["story_quarter", "story_half", "scroll_75", "story_end_visible"] as const;
  return {
    second(active: boolean) {
      if (!active || current !== "story" || choice !== "allow" || seconds >= 180) return;
      seconds++;
      if (seconds === 30) track("story_engaged");
      if (seconds === 180) track("read_3min");
    },
    progress(depth: number) {
      if (current !== "story" || choice !== "allow") return;
      while (milestone < marks.length && depth >= (milestone + 1) / 4) track(marks[milestone++]);
    },
  };
}
