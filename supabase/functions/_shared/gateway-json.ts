// Never guess missing dialogue quotes, endings or braces.
function escapeControls(text: string) {
  let result = '', quoted = false, escaped = false
  for (const c of text) {
    if (escaped) { result += c; escaped = false; continue }
    if (quoted && c === '\\') escaped = true
    if (c === '"') quoted = !quoted
    result += quoted && /[\r\n\t]/.test(c) ? JSON.stringify(c).slice(1, -1) : c
  }
  return result
}

export function parseGatewayJson(raw: string): Record<string, unknown> {
  const clean = raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1').trim()
  const start = clean.indexOf('{'), end = clean.lastIndexOf('}')
  if (start < 0 || end < start || /[\[\]{}]/.test(clean.slice(0, start)) ||
      /[\[\]{}]/.test(clean.slice(end + 1))) throw new Error('invalid_json: expected one complete object')
  const candidate = clean.slice(start, end + 1)
  try {
    return JSON.parse(candidate)
  } catch (original) {
    const repaired = escapeControls(candidate)
    if (repaired !== candidate) {
      try { return JSON.parse(repaired) } catch { /* Report the original position. */ }
    }
    throw new Error('invalid_json: ' + (original instanceof Error ? original.message : 'syntax error'))
  }
}

export function parseCompletion(raw: string, reason: string | null) {
  if (reason === 'length') throw new Error('gateway_response_truncated')
  if (reason !== 'stop') throw new Error('gateway_response_incomplete')
  return parseGatewayJson(raw)
}
