import { describe, expect, it } from "vitest"

import { supportedLanguages, type Language } from "./languages"
import type { Plural } from "./plural"
import { srOnly, type Sentence, type SentencePart } from "./sentence"
import { catalogues } from "./strings"

/**
 * Every argument a catalogue function takes, as empty text, so what it renders is the
 * catalogue's own words; `hidden`, the screen-reader wrapper, preserves its parts.
 */
const blankArguments = new Proxy(
  {},
  { get: (_, key) => (key === "hidden" ? srOnly : "") },
)

/** Counts that reach every plural form of both languages. */
const sampleCounts = [0, 1, 2, 3, 6, 7]

function partText(part: SentencePart): string {
  if (typeof part === "string") return part
  if (part.kind === "marked") return part.text
  if (part.kind === "sr-only") return part.parts.map(partText).join("")
  return ""
}

const text = (value: SentencePart | Sentence): string =>
  Array.isArray(value)
    ? value.map(partText).join("")
    : partText(value as SentencePart)

const isPlural = (value: unknown): value is Plural<Language> =>
  typeof value === "function" && "language" in value

/**
 * Flattens to `[dotted key, text]` pairs: each string, each count's text without its
 * number, and each other function's own words.
 */
function entries(node: object, prefix = ""): [string, string][] {
  return Object.entries(node).flatMap(([key, value]): [string, string][] => {
    const path = `${prefix}${key}`
    if (typeof value === "string") return [[path, value]]
    if (isPlural(value)) {
      return sampleCounts.map((count) => [
        `${path}(${String(count)})`,
        value(count).replace(String(count), ""),
      ])
    }
    if (typeof value === "function") {
      const fill = value as (args: unknown) => SentencePart | Sentence
      return [[path, text(fill(blankArguments))]]
    }
    return entries(value as object, `${path}.`)
  })
}

describe("catalogues", () => {
  it.each(supportedLanguages)("%s has no empty values", (language) => {
    for (const [key, value] of entries(catalogues[language])) {
      expect(value.trim(), key).not.toBe("")
    }
  })
})
