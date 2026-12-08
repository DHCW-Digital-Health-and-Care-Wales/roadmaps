import { describe, expect, it } from "vitest"

import { createI18n } from "@/i18n/create-i18n"
import { supportedLanguages, type Language } from "@/i18n/languages"
import { cy } from "@/i18n/locales/cy"
import { en } from "@/i18n/locales/en"
import { catalogueEntries } from "@/test/catalogue-entries"

import {
  PUBLISH_TIMING_KEYS,
  publishTimingKey,
  type PublishTimingKey,
} from "./publish-timing-key"

const PROMISES_NIGHTLY = /nightly|dros nos/i
const NEUTRAL_TIMING: Record<Language, RegExp> = {
  en: /after (?:its|the site's) next update\.$/,
  cy: /ar ôl ei diweddariad nesaf\.$/,
}
const NIGHTLY_TIMING: Record<Language, string> = {
  en: "after its next nightly update.",
  cy: "ar ôl ei diweddariad nesaf dros nos.",
}

/** English sentences whose subject is "It" (the roadmap), so "the site's" avoids ambiguity. */
const ROADMAP_SUBJECT_KEYS: readonly PublishTimingKey[] = [
  "roadmaps.publishRoadmap.confirm.note.publish",
  "roadmaps.publishRoadmap.confirm.note.unpublish",
  "roadmaps.publishRoadmap.notice.unpublished",
]

const ALL_KEYS = Object.keys(PUBLISH_TIMING_KEYS) as PublishTimingKey[]

describe("publish timing keys (DEF-058)", () => {
  describe.each(supportedLanguages)("in %s", (language) => {
    const { t } = createI18n({ language })

    it("uses neutral timing copy in API mode for all eleven keys, never promising a nightly update (S1)", () => {
      for (const key of ALL_KEYS) {
        const text = t(publishTimingKey("api", key))
        expect(text, key).toMatch(NEUTRAL_TIMING[language])
        expect(text, key).not.toMatch(PROMISES_NIGHTLY)
      }
    })

    it("keeps Google Sheets mode's nightly-update wording unchanged for all eleven keys (S2)", () => {
      for (const key of ALL_KEYS) {
        const text = t(publishTimingKey("sheets", key))
        expect(text, key).toContain(NIGHTLY_TIMING[language])
      }
    })

    it("covers every catalogue string that promises a nightly update", () => {
      const catalogue = language === "en" ? en : cy
      const nightlyKeys = catalogueEntries(catalogue)
        .filter(
          (entry): entry is [string, string] =>
            typeof entry[1] === "string" && PROMISES_NIGHTLY.test(entry[1]),
        )
        .map(([key]) => key)
        .sort()

      expect(nightlyKeys).toEqual([...ALL_KEYS].sort())
    })
  })

  it("names the site rather than ambiguous 'its' when 'It' is the roadmap in English", () => {
    const { t } = createI18n({ language: "en" })
    for (const key of ROADMAP_SUBJECT_KEYS) {
      expect(t(publishTimingKey("api", key)), key).toContain(
        "after the site's next update.",
      )
    }
  })
})
