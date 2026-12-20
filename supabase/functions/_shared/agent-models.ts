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

// Admission and the gateway share the exact same ceiling. A provider bill
// above the configured token rates is settled at actual cost and reported.
export function tokenPlan(agent: AgentType, mode?: string) {
  if (mode === 'desk') return { maxOutputTokens: 1200 }
  if (agent === 'content_factory') return { maxOutputTokens: 5000 }
  if (agent === 'story_intelligence') return { maxOutputTokens: 2200 }
  return { maxOutputTokens: 1800 }
}

export function reservation(agent: AgentType, mode: string | undefined, budget: {
  max_input_tokens: number; max_output_tokens: number; max_model_calls: number
}) {
  const maxOutput = Math.min(Number(budget.max_output_tokens), tokenPlan(agent, mode).maxOutputTokens)
  const maxInput = Number(budget.max_input_tokens)
  const calls = Number(budget.max_model_calls)
  if (![maxInput, maxOutput, calls].every(v => Number.isSafeInteger(v) && v > 0)) throw new Error('invalid_token_limits')
  return { maxOutput, maxInput, cost: tokenCost(routeFor(agent)!, maxInput, maxOutput, calls) }
}
