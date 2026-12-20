// Retire only the original shared photos. A new Studio cover takes precedence.
const sharedPhotos = new Map<string, string>([
  ["the-bad-side-of-the-bed", "/assets/the-well/stories/intimacy-after-distance.jpg"],
  ["please-hold-for-the-bride", "/assets/the-well/stories/grace-and-boundaries.jpg"],
  ["the-spare-half-of-a-table", "/assets/the-well/stories/the-sunday-i-sat-down.jpg"],
  ["the-weather-at-number-six", "/assets/the-well/stories/the-apology-after-school.jpg"],
  ["a-good-shirt-for-wednesday", "/assets/the-well/stories/the-daughter-who-always-says-yes.jpg"],
  ["the-long-way-to-the-car", "/assets/the-well/stories/one-seat-by-the-window.jpg"],
  ["when-your-husband-keeps-saying-no", "/assets/the-well/stories/intimacy-after-distance.jpg"],
  ["the-daughter-who-always-says-yes", "/assets/the-well/stories/grace-and-boundaries.jpg"],
  ["the-list-on-the-fridge", "/assets/the-well/stories/conflict-repair.jpg"],
  ["one-seat-by-the-window", "/assets/the-well/stories/grace-and-boundaries.jpg"],
  ["fourteen-seconds-of-mum", "/assets/the-well/stories/beginning-again-after-loss.jpg"],
  ["the-apology-after-school", "/assets/the-well/story-grace-in-the-quiet.webp"],
  ["the-woman-in-the-class-photo", "/assets/the-well/stories/beginning-again-after-loss.jpg"],
  ["the-spare-key", "/assets/the-well/stories/intimacy-after-distance.jpg"],
  ["the-sunday-i-sat-down", "/assets/the-well/stories/intimacy-after-distance.jpg"],
]);

import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "./supabase";

export type PublicStorySeries = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  featuredQuote: string | null;
  coverUrl: string | null;
  sensitiveTopics: string[];
  publishedAt: string;
};

export type PublicStoryEpisode = {
  id: string;
  seriesId: string;
  episodeNumber: number;
  title: string;
  excerpt: string;
  body: string;
  locked?: boolean;
  readingMinutes: number;
  publishedAt: string;
};

export type PublicChallenge = {
  id: string;
  slug: string;
  title: string;
  prompt: string;
  scriptureReference: string | null;
  estimatedMinutes: number;
  levelRequired: number;
  pointsReward: number;
  publishedAt: string;
};

export type PublicJourney = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  durationDays: number;
  publishedAt: string;
};

export type PublicJourneyStep = {
  id: string; journeyId: string; stepNumber: number; title: string; description: string; challengeId: string | null;
  storySeriesId: string | null; opening: string | null; scriptureReference: string | null; scriptureContext: string | null;
  conversation: string | null; reflectionQuestions: string[]; practice: string | null; prayer: string | null;
  tomorrowInvitation: string | null; estimatedMinutes: number;
};

export type PublicContentCatalog = {
  series: PublicStorySeries[];
  challenges: PublicChallenge[];
  journeys: PublicJourney[];
};

export type PublicContentRepository = {
  loadCatalog(): Promise<PublicContentCatalog>;
  loadEpisodes(seriesId: string): Promise<PublicStoryEpisode[]>;
  loadJourneySteps(journeyId: string): Promise<PublicJourneyStep[]>;
};

type StorySeriesRow = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  featured_quote: string | null;
  cover_url: string | null;
  sensitive_topics: string[] | null;
  published_at: string;
};

type StoryEpisodeRow = {
  locked: boolean;
  id: string;
  series_id: string;
  episode_number: number;
  title: string;
  excerpt: string;
  body: string;
  reading_minutes: number;
  published_at: string;
};

type ChallengeRow = {
  id: string;
  slug: string;
  title: string;
  prompt: string;
  scripture_reference: string | null;
  estimated_minutes: number;
  level_required: number;
  points_reward: number;
  published_at: string;
};

type JourneyRow = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  duration_days: number;
  published_at: string;
};

type JourneyStepRow = { id:string;journey_id:string;step_number:number;title:string;description:string;challenge_id:string|null;
 story_series_id:string|null;opening:string|null;scripture_reference:string|null;scripture_context:string|null;conversation:string|null;
 reflection_questions:string[]|null;practice:string|null;prayer:string|null;tomorrow_invitation:string|null;estimated_minutes:number };

const now = () => new Date().toISOString();

function requireData<T>(data: T[] | null, error: { message: string } | null): T[] {
  if (error) throw new Error(`Public content could not be loaded: ${error.message}`);
  return data ?? [];
}

export function createSupabasePublicContentRepository(client: SupabaseClient): PublicContentRepository {
  // Page explicitly so older titles stay searchable and addressable by their original links.
  async function publishedSeries(visibleAt: string) {
    const rows = new Map<string, StorySeriesRow>();
    let cursor: string | undefined;
    for (;;) {
      let query = client.from("reader_series")
        .select("id,slug,title,summary,featured_quote,cover_url,sensitive_topics,published_at")
        .eq("status", "published")
        .lte("published_at", visibleAt)
        .order("id", { ascending: true })
        .limit(24);
      if (cursor) query = query.gt("id", cursor);
      const result = await query;
      const batch = requireData(result.data as StorySeriesRow[] | null, result.error);
      for (const row of batch) rows.set(row.id, row);
      if (batch.length < 24) break;
      const next = batch[batch.length - 1].id;
      if (cursor && next <= cursor) throw new Error("Unable to advance through the library.");
      cursor = next;
    }
    return [...rows.values()].sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at) || a.id.localeCompare(b.id));
  }
  return {
    async loadCatalog() {
      const visibleAt = now();
      const [seriesResult, challengeResult, journeyResult] = await Promise.all([
        publishedSeries(visibleAt),
        client
          .from("challenges")
          .select("id,slug,title,prompt,scripture_reference,estimated_minutes,level_required,points_reward,published_at")
          .eq("status", "published")
          .lte("published_at", visibleAt)
          .order("published_at", { ascending: false })
          .limit(12),
        client
          .from("journeys")
          .select("id,slug,title,summary,duration_days,published_at")
          .eq("status", "published")
          .lte("published_at", visibleAt)
          .order("published_at", { ascending: false })
          .limit(50),
      ]);

      const series = seriesResult.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        summary: row.summary,
        featuredQuote: row.featured_quote,
        coverUrl: sharedPhotos.get(row.slug) === row.cover_url
          ? `/assets/the-well/stories/${row.slug}.jpg`
          : row.cover_url,
        sensitiveTopics: row.sensitive_topics ?? [],
        publishedAt: row.published_at,
      }));
      const challenges = requireData(challengeResult.data as ChallengeRow[] | null, challengeResult.error).map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        prompt: row.prompt,
        scriptureReference: row.scripture_reference,
        estimatedMinutes: row.estimated_minutes,
        levelRequired: row.level_required,
        pointsReward: row.points_reward,
        publishedAt: row.published_at,
      }));
      const journeys = requireData(journeyResult.data as JourneyRow[] | null, journeyResult.error).map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        summary: row.summary,
        durationDays: row.duration_days,
        publishedAt: row.published_at,
      }));

      return { series, challenges, journeys };
    },

    async loadEpisodes(seriesId) {
      const result = await client.rpc("reader_episodes", { story_id: seriesId })
        .lte("published_at", now())
        .limit(50);

      return requireData(result.data as StoryEpisodeRow[] | null, result.error).map((row) => ({
        id: row.id,
        seriesId: row.series_id,
        episodeNumber: row.episode_number,
        title: row.title,
        excerpt: row.excerpt,
        body: row.body,
        locked: row.locked,
        readingMinutes: row.reading_minutes,
        publishedAt: row.published_at,
      }));
    },

    async loadJourneySteps(journeyId) {
      const result = await client
        .from("journey_steps")
        .select("id,journey_id,step_number,title,description,challenge_id,story_series_id,opening,scripture_reference,scripture_context,conversation,reflection_questions,practice,prayer,tomorrow_invitation,estimated_minutes")
        .eq("journey_id", journeyId)
        .order("step_number", { ascending: true })
        .limit(60);

      return requireData(result.data as JourneyStepRow[] | null, result.error).map((row) => ({
        id: row.id,
        journeyId: row.journey_id,
        stepNumber: row.step_number,
        title: row.title,
        description: row.description,
        challengeId: row.challenge_id, storySeriesId: row.story_series_id, opening: row.opening,
        scriptureReference: row.scripture_reference, scriptureContext: row.scripture_context, conversation: row.conversation,
        reflectionQuestions: row.reflection_questions ?? [], practice: row.practice, prayer: row.prayer,
        tomorrowInvitation: row.tomorrow_invitation, estimatedMinutes: row.estimated_minutes ?? 10,
      }));
    },
  };
}

export async function getPublicContentRepository() {
  const client = await getSupabaseClient();
  return client ? createSupabasePublicContentRepository(client) : null;
}
