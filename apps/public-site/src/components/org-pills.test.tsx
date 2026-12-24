// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import type { Organisation } from "../lib/types"
import { LanguageProvider } from "./language-provider"
import { OrgPills } from "./org-pills"

const organisation = (shortName: Organisation["shortName"]): Organisation => ({
  key: "hb",
  code: "HB",
  group: "other-nhs-wales-bodies",
  shortName,
  name: { en: "Health Board", cy: "" },
  national: false,
})

afterEach(() => {
  cleanup()
  window.history.replaceState(null, "", "/")
})

describe("OrgPills", () => {
  it("marks an English short name shown on a Welsh page", () => {
    window.history.replaceState(null, "", "/product-roadmaps/cy/")
    render(
      <LanguageProvider>
        <OrgPills
          organisations={[
            organisation({ en: "Board", cy: "" }),
            { ...organisation({ en: "Wales", cy: "Cymru" }), key: "w" },
          ]}
        />
      </LanguageProvider>,
    )

    expect(screen.getByText("Board").getAttribute("lang")).toBe("en")
    expect(screen.getByText("Cymru").getAttribute("lang")).toBeNull()
  })
})
