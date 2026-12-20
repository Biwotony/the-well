export type AgentType =
  | "story_intelligence"
  | "content_factory"
  | "growth_retention"
  | "chief_operator";

type JsonObject = Record<string, unknown>;

export const allowedAgents = new Set<AgentType>([
  "story_intelligence",
  "content_factory",
  "growth_retention",
  "chief_operator",
]);

export const agentPrompts: Record<AgentType, string> = {
  story_intelligence:
    "Analyze only approved published-story signals and permitted knowledge. Identify themes, overlap, gaps, sensitivities, and editorial opportunities without profiling readers or inferring private traits. Recommend actions for a human editor; never edit or publish content.",
  content_factory:
    "Create an original private editorial draft for mature Christian women. Write a complete 2,100–2,250 word story in five connected scenes of 420–450 words each. Write the closing scene FIRST. Resolve the central choice through a specific action and a full final sentence. Then supply opening, development, turn and bridge in reading order, leading naturally into that exact ending. Each scene must end on a complete sentence with terminal punctuation. Use plain text with blank lines between paragraphs, no HTML, Markdown, decorative Unicode lettering, headings, recaps, cliffhangers or placeholders. Keep metadata concise. Include the featured quotation in the story. Put five distinct questions in reflection_questions only. Use a warm, realistic voice, careful Scripture context, and explicit safety caveats where abuse, coercion, grief, sexuality, divorce, or mental health appear. Never present invented material as testimony, copy source prose, claim professional authority, or imply that faith requires remaining in danger.",
  growth_retention:
    "Use only supplied, verified aggregate signals. Recommend low-pressure discovery or editorial experiments without inventing metrics, targeting intimate vulnerabilities, creating spiritual scores, sending messages, or executing changes.",
  chief_operator:
    "Use only supplied verified system facts. Include the count and USD amount of any reservation overruns from verified analytics and flag guardrail holds for owner review. Summarize health, costs, failures, risks, owners, and next actions. Never claim access you do not have, approve spending, change permissions, deploy, or direct another agent.",
};

const commonInputKeys = new Set(["knowledge_query", "knowledge_categories"]);
const inputKeys: Record<AgentType, Set<string>> = {
  story_intelligence: new Set([...commonInputKeys, "brief", "published_story_ids", "constraints"]),
  content_factory: new Set([...commonInputKeys, "brief", "audience", "constraints", "format"]),
  growth_retention: new Set(["objective", "verified_metrics", "constraints"]),
  chief_operator: new Set(["objective", "system_snapshot", "constraints"]),
};

const schemas: Record<AgentType, JsonObject> = {
  story_intelligence: {
    type: "object",
    additionalProperties: false,
    required: ["themes", "content_gaps", "overlap_risks", "safety_notes", "recommendations", "limitations"],
    properties: {
      themes: stringArraySchema(1, 10),
      content_gaps: stringArraySchema(1, 10),
      overlap_risks: stringArraySchema(0, 10),
      safety_notes: stringArraySchema(0, 10),
      recommendations: stringArraySchema(1, 10),
      limitations: stringArraySchema(1, 8),
    },
  },
  content_factory: {
    type: "object",
    additionalProperties: false,
    required: ["title", "summary", "featured_quote", "sensitive_topics", "episode", "reflection_questions", "scripture_references", "editorial_notes", "safety_notes", "limitations"],
    properties: {
      title: { type: "string", minLength: 3, maxLength: 140 },
      summary: { type: "string", minLength: 20, maxLength: 1000 },
      featured_quote: { type: "string", minLength: 1, maxLength: 300 },
      sensitive_topics: stringArraySchema(0, 12),
      episode: {
        type: "object",
        additionalProperties: false,
        required: ["title", "excerpt", "body", "reading_minutes"],
        properties: {
          title: { type: "string", minLength: 3, maxLength: 180 },
          excerpt: { type: "string", minLength: 20, maxLength: 600 },
          body: { type: "string", minLength: 800, maxLength: 16000 },
          reading_minutes: { type: "integer", minimum: 3, maximum: 20 },
        },
      },
      reflection_questions: stringArraySchema(2, 5),
      scripture_references: {
        type: "array",
        minItems: 1,
        maxItems: 5,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["reference", "rationale"],
          properties: {
            reference: { type: "string", minLength: 3, maxLength: 80 },
            rationale: { type: "string", minLength: 10, maxLength: 400 },
          },
        },
      },
      editorial_notes: stringArraySchema(1, 10),
      safety_notes: stringArraySchema(1, 10),
      limitations: stringArraySchema(1, 8),
    },
  },
  growth_retention: {
    type: "object",
    additionalProperties: false,
    required: ["hypothesis", "verified_evidence", "experiment", "success_metric", "guardrails", "limitations"],
    properties: {
      hypothesis: { type: "string", minLength: 10, maxLength: 600 },
      verified_evidence: stringArraySchema(0, 10),
      experiment: { type: "string", minLength: 10, maxLength: 1200 },
      success_metric: { type: "string", minLength: 5, maxLength: 400 },
      guardrails: stringArraySchema(1, 10),
      limitations: stringArraySchema(1, 8),
    },
  },
  chief_operator: {
    type: "object",
    additionalProperties: false,
    required: ["health", "costs", "security_concerns", "failures", "priorities", "limitations"],
    properties: {
      health: { type: "string", minLength: 5, maxLength: 1000 },
      costs: stringArraySchema(1, 10),
      security_concerns: stringArraySchema(0, 10),
      failures: stringArraySchema(0, 10),
      priorities: {
        type: "array",
        minItems: 1,
        maxItems: 10,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["action", "owner", "urgency"],
          properties: {
            action: { type: "string", minLength: 5, maxLength: 500 },
            owner: { type: "string", minLength: 2, maxLength: 100 },
            urgency: { type: "string", enum: ["now", "next", "later"] },
          },
        },
      },
      limitations: stringArraySchema(1, 8),
    },
  },
};

const field = { type: "string", minLength: 1, maxLength: 600 };
const desk = {
  type: "object", additionalProperties: false, required: ["verdict","notes","checks","ending"],
  properties: {
    verdict: { type: "string", enum: ["pass","revision","human"] },
    ending: { type: "string", enum: ["complete", "unfinished", "uncertain"] },
    notes: field, checks: stringArraySchema(6, 8),
  },
};
const assets = {
  type: "object", additionalProperties: false,
  required: ["facebook","email","subject","cards","seo_title","seo_description","image_brief"],
  properties: { facebook: field, email: field, subject: field, cards: stringArraySchema(3,3),
    seo_title: field, seo_description: field, image_brief: field },
};
export function responseSchema(agent: AgentType, mode?: string): JsonObject {
  return mode === "desk" ? desk : mode === "assets" ? assets : schemas[agent];
}

// Write the resolution first on the wire. Keep the existing single-body
// contract for stored drafts, validation, editorial review and old responses.
const sceneOrder = ["opening","development","turn","bridge","closing"] as const;
const scene = { type: "string", minLength: 900, maxLength: 3000 };
const wireScenes = ["closing", ...sceneOrder.slice(0,4)];

export function generationSchema(agent: AgentType, mode?: string): JsonObject {
  const schema = responseSchema(agent, mode);
  if (schema !== schemas.content_factory) return schema;
  const props = schema.properties as Record<string,JsonObject>;
  const episode = props.episode;
  return { ...schema, properties: { ...props, episode: { ...episode,
    properties: { ...(episode.properties as JsonObject), body: {
      type: "object", additionalProperties: false, required: wireScenes,
      properties: Object.fromEntries(wireScenes.map(key => [key, scene])),
    } },
  } } };
}

function finished(text: string) {
  const end = text.trim().replace(/["'”’»)\]]+$/u, "").trimEnd();
  return !/<\/?[a-z][^>]*>|[\u{1D400}-\u{1D7FF}]|^\s*#{1,6}\s|\*\*/imu.test(text) &&
    /[.!?]$/u.test(end) && !/\.{2,}$/.test(end) &&
    !/\b(?:to be continued|insert ending|ending goes here|tbd)\b/i.test(text) &&
    !/^\s*(?:#{1,6}\s*)?reflection questions\s*:?\s*$/im.test(text);
}

export function assembleStory(output: JsonObject, legacy = false): JsonObject {
  const episode = output.episode;
  if (!isObject(episode)) throw new Error("missing_episode");
  if (legacy && typeof episode.body === "string") return output;
  const body = episode.body;
  if (!isObject(body) || Object.keys(body).length !== sceneOrder.length) throw new Error("missing_scenes");
  const parts = sceneOrder.map(key => {
    const part = body[key];
    if (typeof part !== "string" || part.trim().length < scene.minLength ||
        part.length > scene.maxLength || !finished(part)) throw new Error("unfinished_" + key);
    return part.trim();
  });
  if (new Set(parts).size !== parts.length) throw new Error("repeated_scene");
  return { ...output, episode: { ...episode, body: parts.join("\n\n") } };
}

export function validateAgentInput(agent: AgentType, value: unknown) {
  const errors: string[] = [];
  if (!isObject(value)) return { errors: ["input_must_be_object"], input: {} };

  const entries = Object.entries(value);
  if (["workflow","version","item_id"].some(key => key in value) &&
      (!["draft","rewrite","desk","assets"].includes(String(value.workflow)) ||
      !/^[0-9a-f-]{36}$/i.test(String(value.item_id)) || !/^[1-9]\d*$/.test(String(value.version)))) errors.push("invalid_workflow");
  if ("orchestration_job_id" in value && !/^[0-9a-f-]{36}$/i.test(String(value.orchestration_job_id))) errors.push("invalid_orchestration_job");
  if (entries.length > 12) errors.push("too_many_input_fields");
  for (const [key, field] of entries) {
    if (!inputKeys[agent].has(key) && !["workflow","version","item_id","orchestration_job_id"].includes(key)) errors.push(`unsupported_input_field:${key}`);
    // Control fields are type-checked above. The server-built claim input
    // carries version as a number, so it must not fall into the string
    // checks below, which previously rejected every desk, draft, rewrite
    // and assets job before reservation.
    if (["workflow","version","item_id","orchestration_job_id"].includes(key)) continue;
    if (key === "knowledge_categories") {
      if (!Array.isArray(field) || field.length > 8 || field.some((item) => typeof item !== "string" || item.length > 80)) {
        errors.push("invalid_knowledge_categories");
      }
      continue;
    }
    if (key === "published_story_ids") {
      if (!Array.isArray(field) || field.length > 25 || field.some((item) => typeof item !== "string" || item.length > 80)) {
        errors.push("invalid_published_story_ids");
      }
      continue;
    }
    if (key === "verified_metrics" || key === "system_snapshot") {
      if (!isObject(field) || JSON.stringify(field).length > 8000) errors.push(`invalid_${key}`);
      continue;
    }
    if (typeof field !== "string" || field.trim().length === 0 || field.length > 6000 || field.includes("\u0000")) {
      errors.push(`invalid_${key}`);
    }
  }

  if (agent === "content_factory" && typeof value.brief !== "string") errors.push("content_factory_brief_required");
  if (agent === "growth_retention" && typeof value.objective !== "string") errors.push("growth_objective_required");
  if (agent === "chief_operator" && !isObject(value.system_snapshot)) errors.push("verified_system_snapshot_required");
  if (JSON.stringify(value).length > 16000) errors.push("input_too_large");

  return { errors: [...new Set(errors)], input: value };
}

function narrative(body: string) {
  return body.split(/^\s*(?:#{1,6}\s*)?reflection questions\s*:?\s*$/im, 1)[0].trim();
}

export function narrativeWordCount(body: string) {
  return narrative(body).split(/\s+/u).filter(word => /[\p{L}\p{N}]/u.test(word)).length;
}

export function validateAgentOutput(agent: AgentType, value: unknown, mode?: string) {
  const errors: string[] = [];
  if (!isObject(value)) return ["output_must_be_object"];
  validateAgainstSchema(value, responseSchema(agent, mode), "$", errors);
  if (agent === "content_factory" && isObject(value.episode) && typeof value.episode.body === "string"
      && narrativeWordCount(value.episode.body) < 2000) {
    errors.push("$.episode.body:minimum_2000_narrative_words");
  }
  if (agent === "content_factory" && isObject(value.episode) && typeof value.episode.body === "string"
      && !finished(value.episode.body)) errors.push("$.episode.body:unfinished_story");
  if (mode === "desk" && value.verdict === "pass" && value.ending !== "complete")
    errors.push("$.ending:cannot_pass_incomplete_story");
  return errors;
}

export function contentFactoryDraft(value: JsonObject) {
  const episode = value.episode as JsonObject;
  const story = narrative(String(episode.body));
  const questions = (value.reflection_questions as string[]).map((question, i) =>
    (i + 1) + ". " + question.trim().replace(/^\d+[.)]\s+/, "").replace(/\s+/g, " ")
  );
  const body = [story, "Reflection questions", questions.join("\n")].join("\n\n");
  return {
    title: String(value.title),
    summary: String(value.summary),
    featuredQuote: String(value.featured_quote),
    sensitiveTopics: (value.sensitive_topics as unknown[]).map(String),
    episodeTitle: String(episode.title),
    episodeExcerpt: String(episode.excerpt),
    episodeBody: body,
    readingMinutes: Math.ceil(narrativeWordCount(story) / 200),
  };
}

function stringArraySchema(minItems: number, maxItems: number): JsonObject {
  return {
    type: "array",
    minItems,
    maxItems,
    items: { type: "string", minLength: 1, maxLength: 600 },
  };
}

function isObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validateAgainstSchema(value: unknown, schema: JsonObject, path: string, errors: string[]) {
  const type = schema.type;
  if (type === "object") {
    if (!isObject(value)) { errors.push(`${path}:expected_object`); return; }
    const properties = schema.properties as Record<string, JsonObject>;
    const required = new Set((schema.required as string[]) ?? []);
    for (const name of required) if (!(name in value)) errors.push(`${path}.${name}:required`);
    if (schema.additionalProperties === false) {
      for (const name of Object.keys(value)) if (!(name in properties)) errors.push(`${path}.${name}:unsupported`);
    }
    for (const [name, child] of Object.entries(value)) if (properties[name]) validateAgainstSchema(child, properties[name], `${path}.${name}`, errors);
    return;
  }
  if (type === "array") {
    if (!Array.isArray(value)) { errors.push(`${path}:expected_array`); return; }
    if (value.length < Number(schema.minItems ?? 0)) errors.push(`${path}:too_few_items`);
    if (value.length > Number(schema.maxItems ?? Infinity)) errors.push(`${path}:too_many_items`);
    value.forEach((item, index) => validateAgainstSchema(item, schema.items as JsonObject, `${path}[${index}]`, errors));
    return;
  }
  if (type === "string") {
    if (typeof value !== "string") { errors.push(`${path}:expected_string`); return; }
    if (value.trim().length < Number(schema.minLength ?? 0)) errors.push(`${path}:too_short`);
    if (value.length > Number(schema.maxLength ?? Infinity)) errors.push(`${path}:too_long`);
    if (Array.isArray(schema.enum) && !schema.enum.includes(value)) errors.push(`${path}:invalid_choice`);
    return;
  }
  if (type === "integer") {
    if (!Number.isInteger(value)) { errors.push(`${path}:expected_integer`); return; }
    if (Number(value) < Number(schema.minimum ?? -Infinity)) errors.push(`${path}:too_small`);
    if (Number(value) > Number(schema.maximum ?? Infinity)) errors.push(`${path}:too_large`);
  }
}
