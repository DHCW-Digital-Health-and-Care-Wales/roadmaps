import { catalogueEntries } from "./catalogue-entries"

const pluralKey = /^(.+)_(zero|one|two|few|many|other)$/

const tagToken = /<(\/?)([a-zA-Z][a-zA-Z0-9_-]*)\s*(\/?)>/g
const interpolationToken =
  /\{\{\s*([a-zA-Z0-9_]+)(?:\s*,\s*([a-zA-Z0-9_]+))?\s*\}\}/g
const formattedPlaceholder = /\{\{\s*[a-zA-Z0-9_]+\s*,\s*[a-zA-Z0-9_]+\s*\}\}/
const nestingToken = /\$t\(([^,)]+)(?:,\s*([^)]*))?\)/g
const jsonStringOrPlaceholder =
  /("(?:\\.|[^"\\])*")|\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g
const countPlaceholder = /^count(?:,|$)/
/**
 * Plural categories whose translation may naturally word out the number rather than
 * interpolating `{{count, number}}` (e.g. Welsh "Dim", "un", "y ddau", English "One").
 */
const wordedCountCategories = new Set(["zero", "one", "two"])

interface ParsedMessage {
  tags: string[]
  placeholders: string[]
  nestedCalls: string[]
  errors: string[]
}

/** Keys with plural suffixes folded to their base, plus each base's categories. */
export function catalogueShape(catalogue: object) {
  const keys = new Set<string>()
  const plurals = new Map<string, Set<string>>()
  for (const [key] of catalogueEntries(catalogue)) {
    const match = pluralKey.exec(key)
    const base = match?.[1] ?? key
    keys.add(base)
    if (match?.[2])
      plurals.set(base, (plurals.get(base) ?? new Set()).add(match[2]))
  }
  return { keys, plurals }
}

const bareVarKey = "$bareVar"

/** Serialises parsed JSON deterministically with sorted object keys. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`
  }
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>
    const keys = Object.keys(record)
    if (
      keys.length === 1 &&
      keys[0] === bareVarKey &&
      typeof record[bareVarKey] === "string"
    ) {
      return `{{${record[bareVarKey]}}}`
    }
    const entries = Object.entries(record)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
    return `{${entries.join(",")}}`
  }
  return JSON.stringify(value)
}

/**
 * Validates the JSON options of a `$t(target, options)` call, preserving both variable
 * bindings and whether each placeholder was bare (e.g. numeric `count`) or quoted.
 */
function parseNestingOptions(
  full: string,
  rawOptions: string,
): { canonical: string } | { error: string } {
  if (formattedPlaceholder.test(rawOptions)) {
    return { error: `formatted placeholder in ${full}` }
  }
  if (/\{\{|\}\}/.test(rawOptions.replace(interpolationToken, ""))) {
    return { error: `malformed placeholder in ${full}` }
  }
  // Wrap bare `{{var}}` values distinctly from quoted strings so JSON.parse validates
  // structure while keeping numeric vs. string argument parity.
  const jsonCandidate = rawOptions.replace(
    jsonStringOrPlaceholder,
    (_match, quoted: string | undefined, variable: string | undefined) =>
      quoted ?? JSON.stringify({ [bareVarKey]: variable ?? "" }),
  )
  try {
    const parsed: unknown = JSON.parse(jsonCandidate)
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return { error: `non-object options in ${full}` }
    }
    return { canonical: canonicalJson(parsed) }
  } catch {
    return { error: `invalid JSON options in ${full}` }
  }
}

/**
 * Parses i18next placeholders, `<Trans>` tags (`<tag />`, `<strong>…</strong>`) and
 * `$t(…)` nesting calls in one catalogue string, reporting any syntax errors.
 *
 * Supported placeholder subset: `{{name}}` and `{{name, format}}` with identifier names
 * (`[a-zA-Z0-9_]+`). Other i18next forms (nested paths, unescaped `{{- x}}`, format
 * options with parentheses) are flagged as stray or unsupported braces.
 */
export function parseMessage(
  value: string,
  knownKeys: ReadonlySet<string>,
): ParsedMessage {
  const tags = new Set<string>()
  const placeholders = new Set<string>()
  const nestedCalls = new Set<string>()
  const errors: string[] = []

  const openTags: string[] = []
  const withoutValidTags = value.replace(
    tagToken,
    (full, closing: string, name: string, selfClose: string) => {
      if (closing && selfClose) {
        errors.push(`malformed tag ${full}`)
        return full
      }
      if (selfClose) {
        tags.add(`<${name} />`)
      } else if (closing) {
        const expected = openTags.pop()
        if (expected !== name) {
          if (expected !== undefined) openTags.push(expected)
          errors.push(`unexpected closing tag </${name}>`)
        }
      } else {
        openTags.push(name)
        tags.add(`<${name}>…</${name}>`)
      }
      return ""
    },
  )
  for (const unclosed of openTags) {
    errors.push(`unclosed tag <${unclosed}>`)
  }
  if (/[<>]/.test(withoutValidTags)) {
    errors.push("stray angle bracket")
  }

  for (const match of value.matchAll(interpolationToken)) {
    const [, name, format] = match
    if (name) placeholders.add(format ? `${name}, ${format}` : name)
  }

  const withoutNesting = value.replace(
    nestingToken,
    (full, rawTarget: string, rawOptions: string | undefined) => {
      const target = rawTarget.trim()
      if (!knownKeys.has(target)) {
        errors.push(`unknown nested key "${target}"`)
      }
      if (rawOptions === undefined) {
        nestedCalls.add(target)
        return ""
      }
      const options = parseNestingOptions(full, rawOptions)
      if ("error" in options) {
        errors.push(options.error)
        nestedCalls.add(target)
      } else {
        nestedCalls.add(`${target}:${options.canonical}`)
      }
      return ""
    },
  )
  if (withoutNesting.includes("$t(")) {
    errors.push("malformed $t() nesting")
  }
  if (/[{}]/.test(withoutNesting.replace(interpolationToken, ""))) {
    errors.push("stray or unsupported brace")
  }

  return {
    tags: [...tags].sort(),
    placeholders: [...placeholders].sort(),
    nestedCalls: [...nestedCalls].sort(),
    errors,
  }
}

function splitPlaceholders(placeholders: readonly string[]) {
  const count: string[] = []
  const other: string[] = []
  for (const placeholder of placeholders) {
    if (countPlaceholder.test(placeholder)) count.push(placeholder)
    else other.push(placeholder)
  }
  return { count, other }
}

function pushListMismatch(
  mismatches: string[],
  key: string,
  label: string,
  actual: readonly string[],
  expected: readonly string[],
) {
  if (actual.join(",") !== expected.join(",")) {
    mismatches.push(
      `${key}: ${label} [${actual.join(", ")}] !== en [${expected.join(", ")}]`,
    )
  }
}

interface PluralParts {
  readonly base: string | undefined
  readonly category: string | undefined
}

interface SourceCatalogue {
  readonly entries: ReadonlyMap<string, string>
  readonly keys: ReadonlySet<string>
}

interface CountPlaceholders {
  readonly actual: readonly string[]
  readonly expected: readonly string[]
}

function resolveSourceKey(
  key: string,
  pluralBase: string | undefined,
  sourceEntries: ReadonlyMap<string, string>,
): string {
  if (sourceEntries.has(key)) return key
  return pluralBase !== undefined ? `${pluralBase}_other` : key
}

/**
 * Count placeholder forms permitted for a translated key: when English words out a small
 * count (e.g. `_one: "One item"`), a translation may still interpolate the count using the
 * plural family's `_other` format.
 */
function allowedCountPlaceholders(
  expectedCount: readonly string[],
  plural: PluralParts,
  source: SourceCatalogue,
): readonly string[] {
  if (expectedCount.length > 0) return expectedCount
  const isWordedCategory =
    plural.category !== undefined && wordedCountCategories.has(plural.category)
  if (!isWordedCategory || plural.base === undefined) return []
  const otherSourceValue = source.entries.get(`${plural.base}_other`)
  if (otherSourceValue === undefined) return []
  return splitPlaceholders(
    parseMessage(otherSourceValue, source.keys).placeholders,
  ).count
}

function pushCountMismatch(
  mismatches: string[],
  key: string,
  counts: CountPlaceholders,
  plural: PluralParts,
  source: SourceCatalogue,
): void {
  const isWordedCategory =
    plural.category !== undefined && wordedCountCategories.has(plural.category)
  if (counts.actual.length > 0) {
    const allowedCount = allowedCountPlaceholders(
      counts.expected,
      plural,
      source,
    )
    pushListMismatch(
      mismatches,
      key,
      "count placeholder",
      counts.actual,
      allowedCount,
    )
  } else if (counts.expected.length > 0 && !isWordedCategory) {
    mismatches.push(
      `${key}: missing count placeholder [${counts.expected.join(", ")}]`,
    )
  }
}

/**
 * Compares tags, `$t()` nesting (including option bindings) and `{{…}}` placeholders in
 * `translated` against `source`, returning a human-readable mismatch for each discrepancy.
 */
export function parityMismatches(translated: object, source: object): string[] {
  const sourceShape = catalogueShape(source)
  const translatedShape = catalogueShape(translated)
  const sourceCatalogue: SourceCatalogue = {
    entries: new Map(
      catalogueEntries(source).map(([key, value]) => [key, String(value)]),
    ),
    keys: sourceShape.keys,
  }
  const mismatches: string[] = []

  for (const [key, rawValue] of catalogueEntries(translated)) {
    const pluralMatch = pluralKey.exec(key)
    const plural: PluralParts = {
      base: pluralMatch?.[1],
      category: pluralMatch?.[2],
    }
    const sourceValue = sourceCatalogue.entries.get(
      resolveSourceKey(key, plural.base, sourceCatalogue.entries),
    )
    if (sourceValue === undefined) continue

    const expected = parseMessage(sourceValue, sourceCatalogue.keys)
    const actual = parseMessage(String(rawValue), translatedShape.keys)

    pushListMismatch(mismatches, key, "tags", actual.tags, expected.tags)
    pushListMismatch(
      mismatches,
      key,
      "nested calls",
      actual.nestedCalls,
      expected.nestedCalls,
    )

    const expectedVars = splitPlaceholders(expected.placeholders)
    const actualVars = splitPlaceholders(actual.placeholders)
    pushListMismatch(
      mismatches,
      key,
      "placeholders",
      actualVars.other,
      expectedVars.other,
    )
    pushCountMismatch(
      mismatches,
      key,
      { actual: actualVars.count, expected: expectedVars.count },
      plural,
      sourceCatalogue,
    )
  }

  return mismatches
}
