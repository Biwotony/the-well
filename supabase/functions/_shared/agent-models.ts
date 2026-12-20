import type { AgentType } from './agent-contracts.ts'

// Vercel Gateway standard USD per million tokens, checked 2026-12-17.
// Keep identity and rates together so a route cannot inherit another model's prices.
const editorial = { model: 'openai/gpt-5.4-mini', input: 0.75, output: 4.50 } as const
const operations = { model: 'openai/gpt-4.1-mini', input: 0.40, output: 1.60 } as const

const routes = {
  story_intelligence: editorial,
  content_factory: editorial,
  growth_retention: operations,
  chief_operator: operations,
} satisfies Record<AgentType, typeof editorial | typeof operations>

export function routeFor(agent: AgentType) {
  return Object.hasOwn(routes, agent) ? routes[agent] : undefined
}

export function tokenCost(route: typeof editorial | typeof operations, input: number, output: number, calls = 1) {
  // Compute integer cents per million first, then round up once to a microdollar.
  const cents = input * Math.round(route.input * 100) + output * Math.round(route.output * 100)
  return Math.ceil(cents * calls / 100) / 1_000_000
}

// Per-workflow output plan. Reserving the maximum-token cost of every run
// made a second run for the same agent impossible on the same day, because
// each agent limit holds roughly one maximum reservation, so the Editorial
// Desk was starved by the brief that preceded it. The reservation is now an
// estimate from the actual prompt size plus the expected output below, the
// gateway call is capped at maxOutputTokens, and the per-agent and global
// daily limits themselves are unchanged. Actual cost still settles the run
// and counts toward the same limits, so an underestimate only ever borrows
// against capacity the next reservation check will see as spent.
export function tokenPlan(agent: AgentType, mode?: string) {
  if (mode === 'desk') return { expectedOutputTokens: 800, maxOutputTokens: 1200 } as const
  if (agent === 'content_factory') return { expectedOutputTokens: 4000, maxOutputTokens: 5000 } as const
  if (agent === 'story_intelligence') return { expectedOutputTokens: 1400, maxOutputTokens: 2200 } as const
  return { expectedOutputTokens: 1200, maxOutputTokens: 1800 } as const
}

export function estimateReservedCost(
  route: typeof editorial | typeof operations,
  estimatedInputTokens: number,
  agent: AgentType,
  mode: string | undefined,
  maxInputTokens: number,
  maxOutputTokens: number,
  maxModelCalls = 1,
) {
  const plan = tokenPlan(agent, mode)
  const input = Math.min(maxInputTokens, Math.max(0, Math.ceil(estimatedInputTokens)))
  const output = Math.min(maxOutputTokens, plan.expectedOutputTokens)
  return tokenCost(route, input, output, maxModelCalls)
}
