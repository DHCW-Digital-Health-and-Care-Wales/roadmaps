import { describe, expect, it } from "vitest"

import { catalogueEntries } from "@/test/catalogue-entries"
import {
  catalogueShape,
  parityMismatches,
  parseMessage,
} from "@/test/catalogue-syntax"

import { supportedLanguages, type Language } from "./languages"
import { cy } from "./locales/cy"
import { en } from "./locales/en"

const catalogues: Record<Language, object> = { en, cy }

describe("catalogues", () => {
  const english = catalogueShape(en)

  it.each(supportedLanguages)("%s has no empty values", (language) => {
    for (const [key, value] of catalogueEntries(catalogues[language])) {
      expect(typeof value === "string" && value.trim() !== "", key).toBe(true)
    }
  })

  it.each(supportedLanguages)("%s has the same keys as en", (language) => {
    const { keys } = catalogueShape(catalogues[language])
    expect([...keys].sort()).toEqual([...english.keys].sort())
  })

  it.each(supportedLanguages)(
    "%s has well-formed tags, placeholders and $t() nesting",
    (language) => {
      const { keys } = catalogueShape(catalogues[language])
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
      const { plurals } = catalogueShape(catalogues[language])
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
      const { comparison, publish, privateEdits, snapshots } = { en, cy }[
        language
      ].roadmaps
      const pairs = [
        [publish.bar.publish, publish.action.publish],
        [publish.bar.save, publish.action.save],
        [publish.bar.draft, publish.action.draft],
        [publish.bar.discard, publish.discardAll],
        [publish.bar.discard, privateEdits.discardAction],
        [snapshots.copyLink, snapshots.copyLinkName],
        [snapshots.copyLink, comparison.copyLinkName],
        [snapshots.publishThisVersion, snapshots.publishThisVersionDated],
      ] as const
      for (const [label, name] of pairs) {
        expect(name.startsWith(label), `${label} / ${name}`).toBe(true)
      }
    },
  )
})
