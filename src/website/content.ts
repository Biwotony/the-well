import { type PublicContentCatalog, type PublicStorySeries } from "../lib/public-content";

export type PublicContentState = {
  catalog: PublicContentCatalog;
  loading: boolean;
  error: string | null;
};

export const rooms = [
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

export const privacyEmail = "privacy@ourhonestdays.com";
export const editorialEmail = "hello@ourhonestdays.com";
export const conversationSlugs = ["when-a-hard-conversation-needs-more-grace", "when-conflict-becomes-the-only-language-you-share"];
export const defaultImage = "/assets/the-well/hero-learning-to-stay.webp";

export function cover(story: PublicStorySeries) {
  return story.coverUrl ?? (story.slug === "the-courage-to-begin-again" ? "/assets/the-well/story-grace-in-the-quiet.webp" : defaultImage);
}

export function publicCoverSources(url: string) {
  if (url === "/assets/the-well/hero-learning-to-stay.webp") return "/assets/the-well/hero-learning-to-stay-768.webp 768w, /assets/the-well/hero-learning-to-stay.webp 1430w";
  if (url === "/assets/the-well/story-grace-in-the-quiet.webp") return "/assets/the-well/story-grace-in-the-quiet-640.webp 640w, /assets/the-well/story-grace-in-the-quiet.webp 960w";
  if (url.startsWith("/assets/the-well/stories/") && url.endsWith(".jpg")) {
    return `${url.slice(0, -4)}-640.jpg 640w, ${url} 1440w`;
  }
  return undefined;
}
