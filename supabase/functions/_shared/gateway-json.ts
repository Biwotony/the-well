// Bounded recovery for model JSON. The gateway is asked for strict
// json_schema output, but in practice Content Factory responses have arrived
// fenced, wrapped in prose, with trailing commas, with raw newlines inside
// the story body, and truncated mid-object. Those shapes are recovered
// deterministically here. Missing dialogue quotes, endings or braces are
// never guessed: unescaped quotes inside a string stay invalid, and an
// object that never closes is reported as truncated so the caller can defer
// or retry within its attempt budget instead of treating it as bad content.

export function extractCompletionText(content: unknown): string | null {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    const parts = content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object') {
          const text = (part as Record<string, unknown>).text
          if (typeof text === 'string') return text
        }
        return null
      })
      .filter((part): part is string => part !== null)
    if (parts.length) return parts.join('')
  }
  return null
}

function escapeControls(text: string) {
  let result = '', quoted = false, escaped = false
  for (const c of text) {
    if (escaped) { result += c; escaped = false; continue }
    if (quoted && c === '\\') { escaped = true; result += c; continue }
    if (c === '"') quoted = !quoted
    result += quoted && /[\r\n\t]/.test(c) ? JSON.stringify(c).slice(1, -1) : c
  }
  return result
}

function stripTrailingCommas(text: string) {
  let result = '', quoted = false, escaped = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (escaped) { result += c; escaped = false; continue }
    if (quoted && c === '\\') { escaped = true; result += c; continue }
    if (c === '"') quoted = !quoted
    if (!quoted && c === ',') {
      let next = i + 1
      while (next < text.length && /\s/.test(text[next])) next++
      if (text[next] === '}' || text[next] === ']') continue
    }
    result += c
  }
  return result
}

// Extract the first balanced {...} object starting at or after `from`.
// Returns the candidate and its end index, or null when the text ends
// before the object closes, which is the truncation signature.
function balancedObject(text: string, from: number): { candidate: string; end: number } | null {
  const start = text.indexOf('{', from)
  if (start < 0) return null
  let depth = 0, quoted = false, escaped = false
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (escaped) { escaped = false; continue }
    if (quoted && c === '\\') { escaped = true; continue }
    if (c === '"') { quoted = !quoted; continue }
    if (quoted) continue
    if (c === '{') depth++
    if (c === '}') {
      depth--
      if (depth === 0) return { candidate: text.slice(start, i + 1), end: i + 1 }
    }
  }
  return null
}

function tryParse(candidate: string): Record<string, unknown> | null {
  const attempts = [
    candidate,
    escapeControls(candidate),
    stripTrailingCommas(candidate),
    stripTrailingCommas(escapeControls(candidate)),
  ]
  for (const attempt of attempts) {
    try {
      const value = JSON.parse(attempt)
      if (value && typeof value === 'object' && !Array.isArray(value)) return value
      return null
    } catch { /* Try the next bounded repair. */ }
  }
  return null
}

export function parseGatewayJson(raw: string): Record<string, unknown> {
  const unfenced = raw.replace(/^\uFEFF/, '').trim()
  const fence = unfenced.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  // Only unwrap a fence that wraps the object. A fence inside a JSON string
  // value, after the opening brace, is story content, not formatting.
  const clean = (fence && !unfenced.slice(0, fence.index).includes('{')
    ? fence[1] : unfenced).trim()
  const firstBrace = clean.indexOf('{')
  if (firstBrace < 0) throw new Error('invalid_json: expected one complete object')
  if (/[\[\]]/.test(clean.slice(0, firstBrace))) {
    throw new Error('invalid_json: expected one complete object')
  }
  // Prose before the object may contain its own braces, so try a bounded
  // number of object starts. A start whose object never closes means the
  // response was cut off, unless a later complete object parses.
  let truncated = false
  let from = firstBrace
  for (let tries = 0; tries < 5; tries++) {
    const found = balancedObject(clean, from)
    if (!found) { truncated = true; break }
    const parsed = tryParse(found.candidate)
    if (parsed) return parsed
    from = clean.indexOf('{', from + 1)
    if (from < 0) break
  }
  if (truncated) throw new Error('truncated_json: object never closes')
  throw new Error('invalid_json: syntax error')
}

export function parseCompletion(raw: string, reason: string | null) {
  if (reason === 'length') throw new Error('gateway_response_truncated')
  if (reason !== 'stop') throw new Error('gateway_response_incomplete')
  try {
    return parseGatewayJson(raw)
  } catch (cause) {
    if (cause instanceof Error && cause.message.startsWith('truncated_json')) {
      throw new Error('gateway_response_truncated')
    }
    throw cause
  }
}
