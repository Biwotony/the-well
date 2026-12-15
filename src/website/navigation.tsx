import { track } from "../lib/analytics";
import { type ReactNode } from "react";
import { type PublicStorySeries } from "../lib/public-content";
import { rooms } from "./content";

export type RootScreen = "home" | "stories" | "journey" | "studio";
export type WebsiteScreen = RootScreen | "story" | "practice" | "submission" | "about" | "privacy" | "missing";

export type WebsiteRoute =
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

export type Navigate = (route: WebsiteRoute) => void;

export function storyPath(story: PublicStorySeries, episodeNumber = 1): WebsiteRoute {
  return { screen: "story", seriesSlug: story.slug, episodeNumber };
}

export function routeHref(route: WebsiteRoute) {
  const params = new URLSearchParams();
  if (route.screen === "stories" && route.room) params.set("room", route.room);
  if (isLocalDemoRequested()) params.set("content", "demo");
  return websiteRoutePath(route) + (params.size ? "?" + params : "");
}

export function RouteLink({ to, navigate, children, ...props }: {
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

export function isLocalDemoRequested() {
  const localHost = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  return localHost && new URLSearchParams(window.location.search).get("content") === "demo";
}

export function readWebsiteRoute(): WebsiteRoute {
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

export function websiteRoutePath(route: WebsiteRoute) {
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

export function routeScreen(route: WebsiteRoute): WebsiteScreen {
  return route.screen;
}
