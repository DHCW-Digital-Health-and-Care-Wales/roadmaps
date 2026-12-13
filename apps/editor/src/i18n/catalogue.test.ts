import { describe, expect, it } from "vitest"

import { catalogueEntries } from "@/test/catalogue-entries"

import { supportedLanguages, type Language } from "./languages"
import { cy } from "./locales/cy"
import { en } from "./locales/en"

const catalogues: Record<Language, object> = { en, cy }
const pluralKey = /^(.+)_(zero|one|two|few|many|other)$/
const tagToken = /<(\/?)([a-zA-Z][a-zA-Z0-9_-]*)\s*(\/?)>/g
const interpolationToken =
  /\{\{\s*([a-zA-Z0-9_]+)(?:\s*,\s*([a-zA-Z0-9_]+))?\s*\}\}/g
const nestingToken = /\$t\(([^,)]+)(?:,\s*([^)]*))?\)/g
const countPlaceholder = /^count(?:,|$)/
/**
 * Plural categories whose translation may naturally word out the number rather than
 * interpolating `{{count, number}}` (e.g. Welsh "Dim", "un", "y ddau").
 */
const wordedCountCategories = new Set(["zero", "one", "two"])

interface ParsedMessage {
  tags: string[]
  placeholders: string[]
  nestedKeys: string[]
  errors: string[]
}

/** Keys with plural suffixes folded to their base, plus each base's categories. */
function shape(catalogue: object) {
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

/**
 * Parses i18next placeholders (`{{key}}`), `<Trans>` tags (`<tag />`, `<strong>…</strong>`)
 * and `$t(…)` nesting calls in one catalogue string, reporting any syntax errors.
 */
function parseMessage(
  value: string,
  knownKeys: ReadonlySet<string>,
): ParsedMessage {
  const tags = new Set<string>()
  const placeholders = new Set<string>()
  const nestedKeys = new Set<string>()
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
      nestedKeys.add(target)
      if (!knownKeys.has(target)) {
        errors.push(`unknown nested key "${target}"`)
      }
      if (rawOptions !== undefined) {
        const substituted = rawOptions.replace(interpolationToken, "0")
        if (/\{\{|\}\}/.test(substituted)) {
          errors.push(`malformed placeholder in ${full}`)
        } else {
          try {
            const parsed: unknown = JSON.parse(substituted)
            if (
              typeof parsed !== "object" ||
              parsed === null ||
              Array.isArray(parsed)
            ) {
              errors.push(`non-object options in ${full}`)
            }
          } catch {
            errors.push(`invalid JSON options in ${full}`)
          }
        }
      }
      return ""
    },
  )
  if (withoutNesting.includes("$t(")) {
    errors.push("malformed $t() nesting")
  }
  if (/[{}]/.test(withoutNesting.replace(interpolationToken, ""))) {
    errors.push("stray brace")
  }

  return {
    tags: [...tags].sort(),
    placeholders: [...placeholders].sort(),
    nestedKeys: [...nestedKeys].sort(),
    errors,
  }
}

/**
 * Compares tags, `$t()` nesting and `{{…}}` placeholders in `translated` against
 * `source`, returning a human-readable mismatch for each discrepancy.
 */
function parityMismatches(translated: object, source: object): string[] {
  const sourceShape = shape(source)
  const translatedShape = shape(translated)
  const sourceEntries = new Map(
    catalogueEntries(source).map(([key, value]) => [key, String(value)]),
  )
  const mismatches: string[] = []

  for (const [key, rawValue] of catalogueEntries(translated)) {
    const value = String(rawValue)
    const pluralMatch = pluralKey.exec(key)
    const pluralBase = pluralMatch?.[1]
    const pluralCategory = pluralMatch?.[2]
    const sourceKey = sourceEntries.has(key)
      ? key
      : pluralBase
        ? `${pluralBase}_other`
        : key
    const sourceValue = sourceEntries.get(sourceKey)
    if (sourceValue === undefined) continue

    const expected = parseMessage(sourceValue, sourceShape.keys)
    const actual = parseMessage(value, translatedShape.keys)

    if (actual.tags.join(",") !== expected.tags.join(",")) {
      mismatches.push(
        `${key}: tags [${actual.tags.join(", ")}] !== en [${expected.tags.join(", ")}]`,
      )
    }
    if (actual.nestedKeys.join(",") !== expected.nestedKeys.join(",")) {
      mismatches.push(
        `${key}: nested keys [${actual.nestedKeys.join(", ")}] !== en [${expected.nestedKeys.join(", ")}]`,
      )
    }

    const expectedNonCount = expected.placeholders.filter(
      (placeholder) => !countPlaceholder.test(placeholder),
    )
    const actualNonCount = actual.placeholders.filter(
      (placeholder) => !countPlaceholder.test(placeholder),
    )
    if (actualNonCount.join(",") !== expectedNonCount.join(",")) {
      mismatches.push(
        `${key}: placeholders [${actualNonCount.join(", ")}] !== en [${expectedNonCount.join(", ")}]`,
      )
    }

    const expectedCount = expected.placeholders.filter((placeholder) =>
      countPlaceholder.test(placeholder),
    )
    const actualCount = actual.placeholders.filter((placeholder) =>
      countPlaceholder.test(placeholder),
    )
    const canOmitCount =
      pluralCategory !== undefined && wordedCountCategories.has(pluralCategory)
    if (actualCount.length > 0) {
      if (actualCount.join(",") !== expectedCount.join(",")) {
        mismatches.push(
          `${key}: count placeholder [${actualCount.join(", ")}] !== en [${expectedCount.join(", ")}]`,
        )
      }
    } else if (expectedCount.length > 0 && !canOmitCount) {
      mismatches.push(
        `${key}: missing count placeholder [${expectedCount.join(", ")}]`,
      )
    }
  }

  return mismatches
}

describe("catalogue syntax checks", () => {
  const known = new Set(["count", "label"])

  it.each([
    ["Remove {{name}} from <organisation />?", []],
    ["<strong>{{members}}</strong> · {{roles}}", []],
    ['$t(label), $t(count, {"count": {{total}} })', []],
    ["<strong>Unclosed", ["unclosed tag <strong>"]],
    [
      "Mismatched <strong>text</em>",
      ["unexpected closing tag </em>", "unclosed tag <strong>"],
    ],
    [
      "Bad </organisation />",
      ["malformed tag </organisation />", "stray angle bracket"],
    ],
    ["Stray < bracket", ["stray angle bracket"]],
    ["Broken {{name} brace", ["stray brace"]],
    ["Single {name} brace", ["stray brace"]],
    ["$t(missing.key)", ['unknown nested key "missing.key"']],
    ["$t(count", ["malformed $t() nesting"]],
    [
      '$t(count, {"count": {{total}})',
      ['invalid JSON options in $t(count, {"count": {{total}})'],
    ],
    ["$t(count, {bad})", ["invalid JSON options in $t(count, {bad})"]],
  ])("validates %j", (message, expectedErrors) => {
    expect(parseMessage(message, known).errors).toEqual(expectedErrors)
  })

  it("reports tag, placeholder, format and nesting mismatches against English", () => {
    const source = {
      leave: "Leave <organisation />?",
      role: "{{name}} is now {{role}}.",
      items_one: "{{count, number}} item",
      items_other: "{{count, number}} items",
      combined: '$t(items, {"count": {{total}} })',
    }
    const broken = {
      leave: "Gadael <org />?",
      role: "{{naem}} yw {{role}}.",
      items_zero: "Dim eitemau",
      items_one: "Un eitem",
      items_two: "Dwy eitem",
      items_few: "{{count}} eitem",
      items_many: "Eitemau",
      items_other: "{{count, number}} o eitemau",
      combined: '$t(leave, {"count": {{total}} })',
    }
    expect(parityMismatches(broken, source)).toEqual([
      "leave: tags [<org />] !== en [<organisation />]",
      "role: placeholders [naem, role] !== en [name, role]",
      "items_few: count placeholder [count] !== en [count, number]",
      "items_many: missing count placeholder [count, number]",
      "combined: nested keys [leave] !== en [items]",
    ])
  })
})

describe("catalogues", () => {
  const english = shape(en)

  it.each(supportedLanguages)("%s has no empty values", (language) => {
    for (const [key, value] of catalogueEntries(catalogues[language])) {
      expect(typeof value === "string" && value.trim() !== "", key).toBe(true)
    }
  })

  it.each(supportedLanguages)("%s has the same keys as en", (language) => {
    const { keys } = shape(catalogues[language])
    expect([...keys].sort()).toEqual([...english.keys].sort())
  })

  it.each(supportedLanguages)(
    "%s has well-formed tags, placeholders and $t() nesting",
    (language) => {
      const { keys } = shape(catalogues[language])
      const problems: string[] = []
      for (const [key, value] of catalogueEntries(catalogues[language])) {
        const { errors } = parseMessage(String(value), keys)
        for (const error of errors) {
          problems.push(`${key}: ${error}`)
        }
      }
      expect(problems).toEqual([])
    },
  )

  it.each(supportedLanguages.filter((language) => language !== "en"))(
    "%s matches en tags, placeholders and $t() nesting",
    (language) => {
      expect(parityMismatches(catalogues[language], en)).toEqual([])
    },
  )

  it.each(supportedLanguages)(
    "%s has every plural form its language uses",
    (language) => {
      const required = new Intl.PluralRules(language).resolvedOptions()
        .pluralCategories
      const { plurals } = shape(catalogues[language])
      expect([...plurals.keys()].sort()).toEqual(
        [...english.plurals.keys()].sort(),
      )
      for (const [base, categories] of plurals) {
        // `zero` is always allowed: i18next uses it for a count of 0 in any language.
        expect(
          [...categories].filter((category) => category !== "zero").sort(),
          base,
        ).toEqual(required.filter((category) => category !== "zero").sort())
      }
    },
  )
})

describe("the foot bar's short labels (STY-052 D11)", () => {
  it.each(supportedLanguages)(
    "%s starts each name with its label, so a spoken label finds it (WCAG 2.5.3)",
    (language) => {
      const { publish } = { en, cy }[language].roadmaps
      const pairs = [
        [publish.bar.publish, publish.action.publish],
        [publish.bar.save, publish.action.save],
        [publish.bar.discard, publish.discardAll],
      ] as const
      for (const [label, name] of pairs) {
        expect(name.startsWith(label), `${label} / ${name}`).toBe(true)
      }
    },
  )
})
