// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { getRoadmaps, setRoadmaps } from "../lib/roadmaps"
import {
  NO_ORG_FILTER,
  type Organisation,
  type OrganisationRef,
} from "../lib/types"
import { LanguageProvider } from "./language-provider"
import { OrgFilterDisclosure } from "./org-filter-disclosure"

const initial = getRoadmaps()
const refs: OrganisationRef[] = [
  {
    key: "all",
    shortName: { en: "All", cy: "" },
    name: { en: "Everyone", cy: "Pawb" },
    // Not national, so only its missing abbreviation leaves the brackets out.
    national: false,
  },
  {
    key: "he",
    abbreviation: { en: "HEIW", cy: "AaGIC" },
    shortName: { en: "Education", cy: "Addysg" },
    name: { en: "Health Education", cy: "Addysg Iechyd" },
    national: false,
  },
  {
    key: "hb",
    abbreviation: { en: "HB", cy: "" },
    shortName: { en: "Board", cy: "" },
    name: { en: "Health Board", cy: "" },
    national: false,
  },
]

const organisations = refs.map((ref): Organisation => ({
  ...ref,
  group: "other-nhs-wales-bodies",
}))

afterEach(() => {
  cleanup()
  setRoadmaps(initial)
  window.history.replaceState(null, "", "/")
})

describe("OrgFilterDisclosure", () => {
  it.each([
    [
      "en",
      [
        ["Everyone", null],
        ["Health Board (HB)", null],
        ["Health Education (HEIW)", null],
      ],
    ],
    [
      "cy",
      [
        ["Pawb", null],
        ["Health Board (HB)", "en"],
        ["Addysg Iechyd (AaGIC)", null],
      ],
    ],
  ])(
    "names each organisation in %s, with its abbreviation only when it has one",
    (language, expected) => {
      const [first] = initial
      if (!first) throw new Error("The example data has no roadmap")
      setRoadmaps([
        {
          ...first,
          organisations: refs,
        },
      ])
      window.history.replaceState(null, "", `/product-roadmaps/${language}/`)
      render(
        <LanguageProvider>
          <OrgFilterDisclosure
            filter={NO_ORG_FILTER}
            organisations={organisations}
            defaultOpen
          />
        </LanguageProvider>,
      )

      const [, ...options] = screen.getAllByRole("option")
      expect(
        options.map((option) => [
          option.textContent,
          option.getAttribute("lang"),
        ]),
      ).toEqual(expected)
    },
  )
})
