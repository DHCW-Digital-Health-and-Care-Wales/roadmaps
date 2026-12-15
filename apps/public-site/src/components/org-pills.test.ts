// @vitest-environment jsdom
import { screen } from "@testing-library/svelte"
import { afterEach, describe, expect, it } from "vitest"
import type { Organisation } from "../lib/types"
import {
  renderWithLanguage,
  resetTestNavigation,
} from "../test/render-with-language"
import OrgPills from "./org-pills.svelte"

const organisation = (shortName: Organisation["shortName"]): Organisation => ({
  id: "hb",
  code: "HB",
  group: "other-nhs-wales-bodies",
  shortName,
  name: { en: "Health Board", cy: "" },
  national: false,
})

afterEach(() => {
  resetTestNavigation()
})

describe("OrgPills", () => {
  it("marks an English short name shown on a Welsh page", () => {
    renderWithLanguage(OrgPills, {
      lang: "cy",
      props: {
        organisations: [
          organisation({ en: "Board", cy: "" }),
          { ...organisation({ en: "Wales", cy: "Cymru" }), id: "w" },
        ],
      },
    })

    expect(screen.getByText("Board").getAttribute("lang")).toBe("en")
    expect(screen.getByText("Cymru").getAttribute("lang")).toBeNull()
  })
})
