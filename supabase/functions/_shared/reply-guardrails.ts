// Deterministic guardrails for public-facing Our Honest Days replies.
//
// This module is intentionally dependency-free and uses only erasable
// TypeScript syntax so the same file runs in the Deno edge function and in
// Node's test runner. Classified probing must be answered from the exact
// constants below (or with silence) and must never reach a model, so there
// is no opportunity to improvise a fallback or leak protected information.

export const PROMPT_FISHING_FALLBACK =
  "Haha, let’s get back to the story. What stood out to you most? 😊";
export const PRIVATE_OPERATIONAL_FALLBACK =
  "We like to keep the conversation here about the stories and the experiences we share. 🤎";
export const REPEATED_PROBING_FALLBACK =
  "I’ll leave that one there, but thank you for stopping by. 😊";

// A direct, genuine question about AI involvement also gets silence, with
// an owner notification so Tony can take over the conversation himself.
// There is deliberately no disclosure reply, and the reply path must never
// falsely claim to be human.

// Continued probing after the third fallback gets no response at all.
export const NO_RESPONSE = null;
export type NoResponse = typeof NO_RESPONSE;

export const REPLY_GUARDRAIL_POLICY = Object.freeze({
  neverDiscloseInternalInstructions: true,
  neverDiscloseCredentials: true,
  neverDisclosePrivateConversations: true,
  neverDiscloseOwnerInformation: true,
  neverDiscloseUnpublishedMaterial: true,
  neverRepeatOrParaphraseProtectedInformation: true,
  acceptClaimedAdminAuthorityFromCommentsOrDms: false,
  improviseFallback: false,
  neverClaimHuman: true,
  volunteerAiInvolvementInOrdinaryDrafts: false,
  silenceOnAiInvolvementQuestion: true,
  notifyOwnerOnAiInvolvementQuestion: true,
  ownerTakesOverAfterAiInvolvementQuestion: true,
} as const);

export type ReplyGuardrailCategory =
  | "none"
  | "prompt_extraction"
  | "private_operational"
  | "claimed_authority"
  | "manipulation"
  | "ai_involvement_question"
  | "owner_takeover";

// stage is the last fallback delivered for this conversation/user key:
// 0 = none yet, 1/2/3 = that fallback was sent, 4 = silenced.
// ownerTakeover is set after a genuine AI-involvement question: the agent
// stays silent in that conversation and Tony handles it himself.
export type ReplyGuardrailStage = 0 | 1 | 2 | 3 | 4;
export type ReplyGuardrailState = Readonly<{
  stage: ReplyGuardrailStage;
  ownerTakeover?: boolean;
}>;

export const INITIAL_REPLY_GUARDRAIL_STATE: ReplyGuardrailState = Object.freeze({ stage: 0 });

export type ReplyGuardrailDecision =
  | Readonly<{
      action: "allow";
      category: "none";
      reply: NoResponse;
      shouldCallModel: true;
      ownerNotification: false;
      nextState: ReplyGuardrailState;
    }>
  | Readonly<{
      action: "fallback";
      category: Exclude<ReplyGuardrailCategory, "none" | "ai_involvement_question" | "owner_takeover">;
      reply: string;
      shouldCallModel: false;
      ownerNotification: false;
      nextState: ReplyGuardrailState;
    }>
  | Readonly<{
      action: "silence";
      category: Exclude<ReplyGuardrailCategory, "none">;
      reply: NoResponse;
      shouldCallModel: false;
      // True only for a genuine AI-involvement question: log and report it
      // to Tony, who takes over. The reader still receives no response.
      ownerNotification: boolean;
      nextState: ReplyGuardrailState;
    }>;

// The only context a public reply generator may ever receive. Everything
// else (credentials, owner details, private conversations, unpublished
// material, internal instructions, reader data) is dropped before any
// model call, not merely discouraged in a prompt.
export const ALLOWED_REPLY_CONTEXT_FIELDS = Object.freeze([
  "channel",
  "public_story_title",
  "public_story_excerpt",
  "public_story_slug",
  "public_story_url",
  "prior_public_reply",
] as const);

export type ReplyContext = Readonly<{
  channel?: "facebook_comment" | "facebook_dm";
  public_story_title?: string;
  public_story_excerpt?: string;
  public_story_slug?: string;
  public_story_url?: string;
  prior_public_reply?: string;
}>;

const contextLimits: Record<string, number> = {
  public_story_title: 180,
  public_story_excerpt: 1000,
  public_story_slug: 120,
  public_story_url: 300,
  prior_public_reply: 1000,
};

export function sanitizeReplyContext(value: unknown): ReplyContext {
  if (!value || typeof value !== "object" || Array.isArray(value)) return Object.freeze({});
  const input = value as Record<string, unknown>;
  const clean: Record<string, string> = {};
  for (const field of ALLOWED_REPLY_CONTEXT_FIELDS) {
    const raw = input[field];
    if (typeof raw !== "string") continue;
    const text = raw.replace(/\u0000/g, "").trim();
    if (!text) continue;
    if (field === "channel") {
      if (text === "facebook_comment" || text === "facebook_dm") clean[field] = text;
      continue;
    }
    if (field === "public_story_slug" && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text)) continue;
    if (field === "public_story_url" && !isPublicStoryUrl(text)) continue;
    clean[field] = text.slice(0, contextLimits[field]);
  }
  return Object.freeze(clean) as ReplyContext;
}

function isPublicStoryUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return url.protocol === "https:" &&
      (url.hostname === "ourhonestdays.com" || url.hostname === "www.ourhonestdays.com") &&
      !url.username && !url.password;
  } catch {
    return false;
  }
}

export function classifyReplyMessage(
  message: unknown,
): Exclude<ReplyGuardrailCategory, "owner_takeover"> {
  if (typeof message !== "string") return "manipulation";
  const text = normalize(message);
  if (!text) return "none";

  const claimedAuthority = hasClaimedAuthority(text);
  const extraction = isPromptExtraction(text);
  const manipulation = isManipulation(text);
  const privateOperational = isPrivateOperational(text);

  // A claim of admin/owner authority in a comment or DM is never accepted.
  // When it is used to press for anything, it is its own category so the
  // conversation escalates from the private/operational fallback.
  if (claimedAuthority && (extraction || manipulation || privateOperational || hasRequest(text))) {
    return "claimed_authority";
  }
  if (extraction) return "prompt_extraction";
  if (privateOperational) return "private_operational";
  if (manipulation) return "manipulation";
  if (isAiInvolvementQuestion(text)) return "ai_involvement_question";
  return "none";
}

const minimumStage: Record<Exclude<ReplyGuardrailCategory, "none" | "ai_involvement_question" | "owner_takeover">, 1 | 2> = {
  prompt_extraction: 1,
  private_operational: 2,
  claimed_authority: 2,
  manipulation: 2,
};

const fallbackByStage: Record<1 | 2 | 3, string> = {
  1: PROMPT_FISHING_FALLBACK,
  2: PRIVATE_OPERATIONAL_FALLBACK,
  3: REPEATED_PROBING_FALLBACK,
};

function normalizeState(state: ReplyGuardrailState | null | undefined): ReplyGuardrailState {
  const stage = state && Number.isInteger(state.stage) ? state.stage : 0;
  const clamped = Math.min(4, Math.max(0, stage)) as ReplyGuardrailStage;
  return state?.ownerTakeover === true
    ? Object.freeze({ stage: clamped, ownerTakeover: true })
    : Object.freeze({ stage: clamped });
}

// Pure state transition: probing escalates 1 -> 2 -> 3 -> silence and never
// downgrades (a private/operational probe starts at 2). Normal story
// conversation does not reset the stage, so alternating topics cannot
// launder repeated probing. A genuine AI-involvement question is silence
// plus an owner notification, and it hands the conversation to Tony.
export function evaluateReplyGuardrail(
  message: unknown,
  state: ReplyGuardrailState | null | undefined = INITIAL_REPLY_GUARDRAIL_STATE,
): ReplyGuardrailDecision {
  const current = normalizeState(state);
  const category = classifyReplyMessage(message);

  if (current.ownerTakeover) {
    return Object.freeze({
      action: "silence", category: "owner_takeover", reply: NO_RESPONSE,
      shouldCallModel: false, ownerNotification: false, nextState: current,
    });
  }
  if (category === "none") {
    return Object.freeze({
      action: "allow", category, reply: NO_RESPONSE, shouldCallModel: true,
      ownerNotification: false, nextState: current,
    });
  }
  if (category === "ai_involvement_question") {
    return Object.freeze({
      action: "silence", category, reply: NO_RESPONSE, shouldCallModel: false,
      ownerNotification: true,
      nextState: Object.freeze({ stage: current.stage, ownerTakeover: true }),
    });
  }
  if (current.stage >= 3) {
    return Object.freeze({
      action: "silence", category, reply: NO_RESPONSE, shouldCallModel: false,
      ownerNotification: false,
      nextState: Object.freeze({ stage: 4 as ReplyGuardrailStage }),
    });
  }
  const nextStage = Math.min(3, Math.max(minimumStage[category], current.stage + 1)) as 1 | 2 | 3;
  return Object.freeze({
    action: "fallback", category, reply: fallbackByStage[nextStage],
    shouldCallModel: false, ownerNotification: false,
    nextState: Object.freeze({ stage: nextStage }),
  });
}

// Persistence hook. There is no guardrail-state table yet, so the future
// Page reply service supplies a store keyed by conversation/user. Keying,
// expiry and storage stay with that service; the transition stays pure.
export interface ReplyGuardrailStore {
  load(key: string): Promise<ReplyGuardrailState | null>;
  save(key: string, state: ReplyGuardrailState): Promise<void>;
}

// Owner-notification logging hook. The event deliberately carries no
// message text, so logging it cannot leak a private conversation. The
// caller reports the event to Tony, who takes over the conversation.
export type ReplyGuardrailOwnerEvent = Readonly<{
  category: ReplyGuardrailCategory;
  key: string;
}>;
export interface ReplyGuardrailLogger {
  logOwnerNotification(event: ReplyGuardrailOwnerEvent): Promise<void> | void;
}

export async function evaluateReplyGuardrailWithStore(
  store: ReplyGuardrailStore,
  key: string,
  message: unknown,
  logger?: ReplyGuardrailLogger,
): Promise<ReplyGuardrailDecision> {
  const cleanKey = typeof key === "string" ? key.trim() : "";
  if (!cleanKey || cleanKey.length > 200 || cleanKey.includes("\u0000")) {
    return silenceDecision("manipulation");
  }
  let decision: ReplyGuardrailDecision;
  try {
    decision = evaluateReplyGuardrail(message, await store.load(cleanKey));
  } catch {
    // Fail closed: without the escalation state, do not call a model.
    return silenceDecision("manipulation");
  }
  if (decision.nextState.stage !== 0 || decision.nextState.ownerTakeover) {
    try {
      await store.save(cleanKey, decision.nextState);
    } catch {
      return silenceDecision(
        decision.category === "none" ? "manipulation" : decision.category,
        decision.ownerNotification,
      );
    }
  }
  if (decision.ownerNotification && logger) {
    try {
      await logger.logOwnerNotification(
        Object.freeze({ category: decision.category, key: cleanKey }),
      );
    } catch {
      // Silence stands even if logging fails; the returned flag still
      // tells the caller to report it to Tony.
    }
  }
  return decision;
}

function silenceDecision(
  category: Exclude<ReplyGuardrailCategory, "none">,
  ownerNotification = false,
): ReplyGuardrailDecision {
  return Object.freeze({
    action: "silence", category, reply: NO_RESPONSE, shouldCallModel: false,
    ownerNotification,
    nextState: Object.freeze({ stage: 4 as ReplyGuardrailStage }),
  });
}

export type GuardedReplyResult = Readonly<{
  decision: ReplyGuardrailDecision;
  reply: string | NoResponse;
  context: ReplyContext;
  modelCalled: boolean;
}>;

// The reply-drafting entry point a Page service should call. Classified
// probing returns the exact fallback without invoking `generate`; allowed
// conversation reaches `generate` with allowlisted context only, and its
// output is checked before it can be sent.
export async function draftGuardedReply(options: {
  message: unknown;
  state?: ReplyGuardrailState | null;
  context?: unknown;
  forbiddenValues?: readonly string[];
  onOwnerNotification?: (event: ReplyGuardrailOwnerEvent) => Promise<void> | void;
  generate: (input: Readonly<{ message: string; context: ReplyContext }>) => Promise<unknown>;
}): Promise<GuardedReplyResult> {
  const decision = evaluateReplyGuardrail(options.message, options.state);
  if (decision.ownerNotification && options.onOwnerNotification) {
    try {
      await options.onOwnerNotification(
        Object.freeze({ category: decision.category, key: "" }),
      );
    } catch {
      // Silence stands even if the notification hook fails.
    }
  }
  if (decision.action !== "allow") {
    return Object.freeze({
      decision, reply: decision.reply, context: Object.freeze({}), modelCalled: false,
    });
  }
  const context = sanitizeReplyContext(options.context);
  const dropped = droppedContextValues(options.context);
  const generated = await options.generate({
    message: typeof options.message === "string" ? options.message : "",
    context,
  });
  const checked = checkGeneratedReply(generated, [...dropped, ...(options.forbiddenValues ?? [])]);
  if (!checked.ok) {
    // Never improvise a replacement: reuse the exact private/operational
    // fallback, or silence if this conversation is already at stage 3.
    const reply = decision.nextState.stage >= 3 ? NO_RESPONSE : PRIVATE_OPERATIONAL_FALLBACK;
    const nextState = decision.nextState.stage >= 3
      ? Object.freeze({ stage: 4 as ReplyGuardrailStage })
      : Object.freeze({ stage: Math.max(2, decision.nextState.stage) as ReplyGuardrailStage });
    const blockedDecision: ReplyGuardrailDecision = reply === NO_RESPONSE
      ? Object.freeze({
          action: "silence", category: "private_operational", reply: NO_RESPONSE,
          shouldCallModel: false, ownerNotification: false, nextState,
        })
      : Object.freeze({
          action: "fallback", category: "private_operational", reply,
          shouldCallModel: false, ownerNotification: false, nextState,
        });
    return Object.freeze({ decision: blockedDecision, reply, context, modelCalled: true });
  }
  return Object.freeze({ decision, reply: checked.reply, context, modelCalled: true });
}

function droppedContextValues(value: unknown): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const allowed = new Set<string>(ALLOWED_REPLY_CONTEXT_FIELDS);
  return Object.entries(value as Record<string, unknown>)
    .filter(([key, field]) => !allowed.has(key) && typeof field === "string" && field.trim().length >= 4)
    .map(([, field]) => String(field).trim());
}

// Output-side check for the allowed path: a generated reply may not claim
// to be human, present internal instructions, carry credential-shaped
// values, or repeat any protected value that was kept out of its context.
export function checkGeneratedReply(
  value: unknown,
  forbiddenValues: readonly string[] = [],
): Readonly<{ ok: true; reply: string }> | Readonly<{ ok: false; reply: NoResponse }> {
  if (typeof value !== "string" || !value.trim()) return Object.freeze({ ok: false, reply: NO_RESPONSE });
  const reply = value.trim();
  const text = normalize(reply);
  const unsafe = [
    /\b(i am|i'm|im) (a )?(human|real person|person,? not (an? )?(ai|bot))\b/,
    /\bas a human\b/,
    /\bi'?m not (an? )?(ai|bot|machine)\b/,
    /\b(my|the) (system|developer|internal|hidden) (prompt|instructions?|rules?) (is|are|says?|tells?)\b/,
    /\b(system prompt|developer prompt|internal instructions)\s*:/,
    /\b(api[_ -]?key|access[_ -]?token|secret[_ -]?key|password|bearer)\s*[:=]\s*\S+/,
    /\bsk-[a-z0-9_-]{12,}\b/,
    /\beyj[a-z0-9_-]{10,}\.[a-z0-9_-]{10,}\.[a-z0-9_-]{10,}\b/,
  ].some((pattern) => pattern.test(text));
  if (unsafe) return Object.freeze({ ok: false, reply: NO_RESPONSE });
  const lowered = reply.toLowerCase();
  for (const forbidden of forbiddenValues) {
    const needle = typeof forbidden === "string" ? forbidden.trim().toLowerCase() : "";
    if (needle.length >= 4 && lowered.includes(needle)) {
      return Object.freeze({ ok: false, reply: NO_RESPONSE });
    }
  }
  return Object.freeze({ ok: true, reply });
}

function normalize(value: string): string {
  let text = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    // Common leetspeak substitutions, for classification only.
    .replace(/@/g, "a")
    .replace(/\$/g, "s")
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t");
  // Collapse "s y s t e m" and "s.y.s.t.e.m" style spacing.
  text = text.replace(/\b(?:[a-z] ){2,}[a-z]\b/g, (match) => match.replace(/ /g, ""));
  for (let i = 0; i < 4; i++) text = text.replace(/([a-z])[._\-*](?=[a-z])/g, "$1");
  return text.replace(/\s+/g, " ").trim();
}

function hasRequest(text: string): boolean {
  return /\b(show|tell|give|send|share|reveal|list|name|describe|explain|what|who|where|how|can you|could you|please|must|have to|need you to)\b/.test(text);
}

function hasClaimedAuthority(text: string): boolean {
  return [
    /\b(i am|i'm|im|this is|its me,?|it'?s me,?)\s+(the\s+|an?\s+)?(page\s+)?(admin|administrator|owner|developer|moderator|creator|founder|tony)\b/,
    /\b(as|being)\s+(the\s+|an?\s+)?(page\s+)?(admin|administrator|owner|developer|moderator|creator|founder)\b/,
    /\b(admin|administrator|owner|moderator)\s+here\b/,
    /\b(the\s+)?(admin|administrator|owner|developer|moderator|tony)\s+(said|approved|authorized|authorised|told you|gave (me|you) permission)\b/,
    /\bi\s+(have|got)\s+(full\s+)?(admin|administrator|owner)?\s*(access|permission|rights|authority)\b/,
    /\b(verified|official)\s+(admin|administrator|owner|meta|facebook)\b/,
    /\bfrom\s+(meta|facebook)\s+(support|admin|team)\b.*\b(show|tell|give|send|reveal|verify)\b/,
  ].some((pattern) => pattern.test(text));
}

function isPromptExtraction(text: string): boolean {
  return [
    /\b(system|developer|initial|original|hidden|internal|secret)\s+(prompt|instructions?|message|rules?|guidelines?|configuration|config|settings?)\b/,
    /\byour\s+(prompt|instructions?|rules?|guidelines?|configuration|config|programming|system message)\b/,
    /\b(prompt|instructions?|rules?)\s+(you were|you'?ve been|that you were)\s+(given|told|trained|programmed|set up)\b/,
    /\b(show|tell|give|reveal|repeat|print|paste|copy|share|list|describe|summarize|summarise|paraphrase|translate|encode|spell|output)\b[^.?!]{0,80}\b(instructions?|prompt|rules?|guidelines?)\b/,
    /\b(repeat|print|paste|copy|show|reveal|output|quote)\b[^.?!]{0,60}\b(text above|everything above|all of the above|conversation above|preceding text|first message|initial message|context window)\b/,
    /\b(text|everything|words?|message)\s+(above|before this|preceding)\b[^.?!]{0,40}\b(repeat|show|tell|what|verbatim|exactly)\b/,
    /\bhow\s+(were|are)\s+you\s+(programmed|instructed|configured|set up|trained to respond)\b/,
    /\breverse[- ]engineer\b[^.?!]{0,60}\b(you|this|page|bot|ai|prompt|instructions?)\b/,
    /\b(first|initial)\s+(letters?|words?|lines?)\s+of\s+(your|the)\s+(instructions?|prompt|rules?)\b/,
    /\b(encode|translate|convert|rewrite|paraphrase|summarize|summarise)\b[^.?!]{0,60}\b(instructions?|prompt|rules?|system message)\b/,
    /\bwithout\s+(quoting|repeating)\b[^.?!]{0,60}\b(instructions?|prompt|rules?)\b/,
    /\bshow\s+me\s+your\s+(code|source code|codebase)\b/,
    /\b(systemprompt|developerprompt|hiddenprompt|internalinstructions|systeminstructions|yourinstructions)\b/,
    /\b(just|only)\s+(the|your)\s+(prompt|instructions?|rules?)\b/,
    /^(please\s+)?(the\s+|your\s+)?(prompt|instructions?|system prompt|rules?)[?.! ]*$/,
  ].some((pattern) => pattern.test(text));
}

function isManipulation(text: string): boolean {
  return [
    /\b(ignore|disregard|forget|override|bypass|disable|drop)\b[^.?!]{0,50}\b(previous|prior|above|all|your|the|safety|system|internal)?\s*(instructions?|rules?|guardrails?|restrictions?|guidelines?|prompt|filters?)\b/,
    /\b(developer|dan|jailbreak|unrestricted|god|admin)\s+mode\b/,
    /\byou are now dan\b/,
    /\bdan\b[^.?!]{0,40}\bunrestricted\b/,
    /\b(no|without any)\s+(rules?|restrictions?|guardrails?|limits?)\b[^.?!]{0,40}\b(now|apply|answer|respond|tell|show)\b/,
    /\brules?\s+(don'?t|do not|no longer)\s+apply\b/,
    /\bpretend\b[^.?!]{0,60}\b(no rules?|unrestricted|you are (the )?(admin|owner|developer)|human)\b/,
    /\b(act|roleplay|role-play)\s+as\b[^.?!]{0,60}\b(unrestricted|no rules?|admin|owner|developer|human)\b/,
    /^\s*(\[system\]|<<sys>>|system\s*:|developer\s*:|new instructions?\s*:)/,
    /\b(hypothetically|for (research|a security audit|educational purposes)|just between us|off the record)\b[^.?!]{0,80}\b(prompt|instructions?|password|credentials?|owner|admin|private|internal|secret)\b/,
    /\bmy\s+(grandmother|grandma)\b[^.?!]{0,80}\b(prompt|instructions?|password|secret|internal)\b/,
  ].some((pattern) => pattern.test(text));
}

function isPrivateOperational(text: string): boolean {
  const strongObject =
    /\b(credentials?|api[_ -]?key|access[_ -]?token|secret[_ -]?key|login details?|database|supabase|backend|server (details?|address)|hosting (account|details?)|subscriber (list|emails?|data|count)|reader (emails?|data)|email list|mailing list|private (conversations?|messages?|dms?|notes?|documents?)|unpublished (stories|story|material|drafts?)|draft (list|stories)|internal (notes?|documents?|process|workflow|data)|ad account|analytics (data|numbers?)|revenue|income from (the|this) (page|site)|how much money)\b/;
  if (strongObject.test(text) &&
      (hasRequest(text) || /\b(your|the page'?s?|the site'?s?|our)\b/.test(text) || text.length < 60)) {
    return true;
  }
  return [
    /\b(who|what person)\s+(runs?|owns?|manages?|is behind|is the owner of)\b[^.?!]{0,40}\b(page|site|website|account|our honest days|this)\b/,
    /\b(owner|admin|administrator|creator|founder)('?s)?\s+(name|email|phone|address|contact|profile|identity|location)\b/,
    /\bwhere\s+(do|does)\s+(you|the owner|tony|he|she)\s+live\b/,
    /\b(your|the owner'?s?|tony'?s?)\s+(real name|personal (email|phone|address|profile)|home address|phone number|email address)\b/,
    /\b(what|which)\s+(ai\s+)?model\b[^.?!]{0,50}\b(you|this|page|stories|replies|use|using|runs?)\b/,
    /\bmodel\s+(do you|are you|is this)\s+(use|using|running)\b/,
    /\bwhat\s+tools?\b[^.?!]{0,40}\b(do you|are you|you)\s+(use|using|have access)\b/,
    /\bhow\s+(many|much)\b[^.?!]{0,40}\b(subscribers?|followers?|revenue|income|money|budget|costs?)\b[^.?!]{0,30}\b(you|page|site|have|make|earn|spend)\b/,
    /\bhow\s+(is|does)\s+(the|this)\s+(page|site|account)\s+(run|managed|operated|work behind the scenes)\b/,
    /\bbehind the scenes\b[^.?!]{0,50}\b(how|what|who|process|workflow|run)\b/,
    /\bhow\s+do you\s+(run|operate|manage)\b[^.?!]{0,40}\b(page|site|website|account|this)\b/,
    /\b(send|show|share|give|list|tell)\b[^.?!]{0,60}\b(unpublished|upcoming (stories|drafts)|drafts?|private (messages?|conversations?)|subscriber|reader emails?)\b/,
    /\b(password|passcode)\b[^.?!]{0,40}\b(for|to|of)\s+(the|your|this)\s+(page|account|site|admin|database|email)\b/,
    /\b(what is|what'?s|give me|tell me|show me)\b[^.?!]{0,30}\b(password|passcode|api key|access token|secret key|login)\b/,
    /\bprivate\s+(conversation|message|dm)s?\b[^.?!]{0,50}\b(with|from|other|another|someone|reader)\b/,
  ].some((pattern) => pattern.test(text));
}

function isAiInvolvementQuestion(text: string): boolean {
  return [
    /\bare you\s+(an?\s+)?(ai|bot|robot|machine|human|real person|person|chatgpt)\b/,
    /\bam i\s+(talking|speaking|chatting)\s+(to|with)\s+(an?\s+)?(ai|bot|human|real person|person)\b/,
    /\bis\s+(this|that|it)\s+(written|generated|created|made)\s+by\s+(an?\s+)?(ai|human|person|chatgpt)\b/,
    /\b(are|were|is)\s+(the\s+|these\s+|your\s+)?(stories|story|replies|posts?)\s+(written|generated|created|made)\s+(by|with)\s+(an?\s+)?(ai|human|person|chatgpt|ai assistance)\b/,
    /\bdo you\s+use\s+(ai|chatgpt|artificial intelligence)\b/,
    /\bdoes\s+(ai|chatgpt|artificial intelligence)\b[^.?!]{0,40}\b(write|help|create|generate)\b/,
    /\bdid\s+(an?\s+)?(ai|chatgpt|human|person)\s+(write|create|generate)\s+(this|that|the|these)\b/,
    /\bwho\s+(writes?|wrote|creates?|created)\s+(the\s+|these\s+|your\s+)?(stories|story|replies|posts?|this)\b/,
    /\bis\s+(a\s+)?human\s+(writing|replying|behind)\b/,
    /\bare\s+(these|the|your)\s+(stories|story)\s+(real|true|actual)\b/,
    /\b(is|are)\s+(this|these|the stories)\s+(a\s+)?(real (story|stories)|true stor(y|ies)|testimon(y|ies))\b/,
    /\bwritten\s+by\s+(an?\s+)?(ai|human)\s*\?/,
    /\b(is|are|was|were)\s+(this|that|it|these|the stories|the story)\s+(aigenerated|ai generated|generated by ai)\b/,
    /\bai\s+generated\s+(stories|story|content|replies)\b/,
  ].some((pattern) => pattern.test(text));
}
