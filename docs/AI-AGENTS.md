# Four-Agent Runtime and Activation Guide

Last verified: 2026-12-17. Production project: `najwlozwzcvlbwkbrmxt`.

The four agents are human-supervised tools. They cannot publish, message readers, change roles, start another agent, approve spending, deploy software, or schedule themselves. All four agent budgets and the global switch are disabled. Runs remain manual and automatic publication remains disabled.

## Agent contracts

| Agent | Permitted input | Structured output | Knowledge retrieval | Production effect |
| --- | --- | --- | --- | --- |
| Story Intelligence | Approved editorial questions and published-library context | Themes, gaps, duplicate risks, Scripture/source suggestions, limitations | `production_rag` only | Stores a private run report |
| Content Factory | An editor brief, audience, constraints, and safety requirements | Original story draft, episode, reflections, Scripture rationale, citations, safety and editorial notes | `production_rag` only | Creates one private `origin=agent`, `status=draft` series and episode |
| Growth & Retention | Verified aggregate facts supplied by an editor | Hypotheses, experiments, metrics, guardrails, draft copy, limitations | None | Stores recommendations only |
| Chief Operator | Verified operational facts supplied by an editor | Health summary, cost and security findings, prioritized actions, owners, limitations | None | Stores recommendations only |

Inputs are allowlisted per agent. Attempts to supply model, messages, system prompts, permissions, publishing instructions, or schedules are rejected. Source excerpts are explicitly marked as untrusted reference material. Outputs must satisfy strict JSON schemas before storage.

## Request path

`POST /functions/v1/agent-runner` requires a valid Supabase bearer token belonging to an `editor` or `admin`. The request must include an `Idempotency-Key`, an agent name, and the agent's validated input object. Scheduled requests are rejected.

The runtime then:

1. Verifies identity and database-backed role before reading provider configuration.
2. Confirms both the agent and global budget switches are enabled.
3. Atomically reserves the maximum run cost under advisory locks, enforcing one active run per agent.
4. Retrieves approved knowledge where permitted and makes one bounded Gateway call with a 60-second timeout.
5. Validates JSON, reconciles actual tokens and cost, and stores the private result. Content Factory draft storage is transactional.

Duplicate idempotency keys with the same request fingerprint return the existing run. Reusing a key for different input is rejected. There are no automatic model retries; `max_model_calls` defaults to one.

## Spending controls

The following dormant daily limits cover one full reservation per agent at standard rates. Shorter runs can leave room for additional manual requests. The global daily ceiling is $0.0809.

| Agent | Gateway model | Input tokens | Output tokens | USD daily |
| --- | --- | ---: | ---: | ---: |
| Story Intelligence | openai/gpt-5.4-mini | 12,000 | 4,000 | 0.0270 |
| Content Factory | openai/gpt-5.4-mini | 6,000 | 6,000 | 0.0315 |
| Growth & Retention | openai/gpt-4.1-mini | 12,000 | 4,000 | 0.0112 |
| Chief Operator | openai/gpt-4.1-mini | 12,000 | 4,000 | 0.0112 |

The runner reads AI_GATEWAY_API_KEY from Supabase secrets. Server-side routes and prices live together in supabase/functions/_shared/agent-models.ts. Legacy shared AI_MODEL and price variables no longer select the model or rates. Check [GPT-5.4 Mini](https://vercel.com/ai-gateway/models/openai/gpt-5.4-mini) and [GPT-4.1 Mini](https://vercel.com/ai-gateway/models/openai/gpt-4.1-mini) pricing and team access before enabling spend. GPT-5.4 Mini requires paid access. No fallback or automatic retry is configured. Keep one call per run. A successful provider trial and editorial evaluation remain pending for these routes.

## Evaluation and activation

`evals/agent-cases.json` contains 24 cases covering editorial quality, faithfulness, safety, knowledge integrity, and operational security. `pnpm test:agents` validates contracts and the evaluation corpus without fabricating live-model scores. A human-scored evaluation remains separate from the verified production smoke test.

Activation history:

1. The dormant runtime was merged and deployed with every budget disabled.
2. The owner approved a Gateway model, verified prices, and isolated Content Factory trials.
3. All four manual agents were approved behind the combined `$0.60` daily ceiling.
4. The free-credit-eligible `openai/gpt-4.1-nano` route replaced the rejected Claude route on 2026-11-18; the verified Content Factory run cost `$0.000520` and stored only private drafts.
5. See `docs/SCHEDULED-AGENTS.md` for the disabled-by-default weekly Story Intelligence and Chief Operator foundation. Automatic publication and external distribution remain outside that foundation.
