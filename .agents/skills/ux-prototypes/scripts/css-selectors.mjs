// CSS selector lexical helpers shared by assemble.mjs (stylesheet scoping) and
// compact-page.mjs (rule matching and dynamic pseudo-class neutralisation).

const DYNAMIC_PSEUDO =
  /^:(?:hover|focus-visible|focus-within|focus|active|target)(?![\w-])/i

function consumeQuotedChar(selector, state, onVerbatim) {
  const char = selector[state.i]
  if (char === "\\" && state.i + 1 < selector.length) {
    state.i += 1
    onVerbatim?.(char + selector[state.i])
    return
  }
  if (char === state.quote) state.quote = ""
  onVerbatim?.(char)
}

function consumeLexicalToken(selector, state, onVerbatim) {
  if (state.quote) {
    consumeQuotedChar(selector, state, onVerbatim)
    return true
  }
  const char = selector[state.i]
  if (char === "\\" && state.i + 1 < selector.length) {
    state.i += 1
    onVerbatim?.(char + selector[state.i])
    return true
  }
  if (char === '"' || char === "'") {
    state.quote = char
    onVerbatim?.(char)
    return true
  }
  if (char === "[") {
    state.bracket += 1
    onVerbatim?.(char)
    return true
  }
  if (char === "]") {
    state.bracket = Math.max(0, state.bracket - 1)
    onVerbatim?.(char)
    return true
  }
  return false
}

function updateParenDepth(char, state) {
  if (state.bracket !== 0) return
  if (char === "(") state.paren += 1
  else if (char === ")") state.paren = Math.max(0, state.paren - 1)
}

/**
 * Walks `selector`, advancing past quoted strings, backslash escapes and `[` /
 * `]` brackets (passing each skipped token to `onVerbatim(chunk)` when
 * provided), and invoking `onChar(char, index, { paren, bracket })` for every
 * remaining character (with `onVerbatim` receiving unhandled characters).
 * Returning a number from `onChar` advances the cursor to that index; returning
 * `false` stops walking early.
 */
function walkSelector(selector, startIndex, onChar, onVerbatim) {
  const state = { i: startIndex, paren: 0, bracket: 0, quote: "" }
  for (; state.i < selector.length; state.i += 1) {
    if (consumeLexicalToken(selector, state, onVerbatim)) continue
    const char = selector[state.i]
    updateParenDepth(char, state)
    const result = onChar(char, state.i, {
      paren: state.paren,
      bracket: state.bracket,
    })
    if (result === false) return
    if (typeof result === "number") {
      state.i = result
      continue
    }
    onVerbatim?.(char)
  }
}

/** A selector list's selectors: split at its own commas, not inside (), [] or quotes. */
export function selectorsOf(list) {
  const selectors = []
  let from = 0
  walkSelector(list, 0, (char, i, { paren, bracket }) => {
    if (char === "," && paren === 0 && bracket === 0) {
      selectors.push(list.slice(from, i))
      from = i + 1
    }
  })
  return [...selectors, list.slice(from)]
}

function findMatchingParen(selector, openIndex) {
  let found = -1
  walkSelector(selector, openIndex, (char, i, { paren, bracket }) => {
    if (bracket === 0 && char === ")" && paren === 0) {
      found = i
      return false
    }
  })
  return found
}

/**
 * Neutralises dynamic pseudo-classes (`:hover`, `:focus`, etc.) at every
 * nesting depth so static DOM matching conservatively detects interactive rules:
 * each dynamic pseudo becomes `:is(*)`, and any `:not(...)` containing one
 * becomes `:is(*)` so it errs towards matching.
 */
function neutralizeDynamicPseudos(selector) {
  let out = ""
  walkSelector(
    selector,
    0,
    (char, i, { bracket }) => {
      if (bracket !== 0 || char !== ":" || selector[i - 1] === ":") {
        return undefined
      }
      const rest = selector.slice(i)
      const notMatch = rest.match(/^:not\(/i)
      if (notMatch) {
        const open = i + notMatch[0].length - 1
        const close = findMatchingParen(selector, open)
        if (close !== -1) {
          const inner = selector.slice(open + 1, close)
          const neutralInner = neutralizeDynamicPseudos(inner)
          out +=
            neutralInner !== inner ? ":is(*)" : selector.slice(i, close + 1)
          return close
        }
      }
      const dynMatch = rest.match(DYNAMIC_PSEUDO)
      if (dynMatch) {
        out += ":is(*)"
        return i + dynMatch[0].length - 1
      }
      return undefined
    },
    (chunk) => {
      out += chunk
    },
  )
  return out
}

/** Splits `selectorText` and adds a dynamic-pseudo-neutralised variant where needed. */
export function selectorVariants(selectorText) {
  const variants = []
  for (const raw of selectorsOf(selectorText)) {
    const selector = raw.trim()
    if (!selector) continue
    variants.push(selector)
    const neutral = neutralizeDynamicPseudos(selector)
    if (neutral !== selector) variants.push(neutral)
  }
  return variants
}
