// @vitest-environment jsdom
import { screen } from "@testing-library/svelte"
import { afterEach, describe, expect, it } from "vitest"
import fixture from "../../e2e/fixtures/roadmaps.json"
import type { Roadmap } from "../lib/types"
import {
  renderWithLanguage,
  resetTestNavigation,
} from "../test/render-with-language"
import OurValue from "./our-value.svelte"

const [base] = fixture as Roadmap[]
if (!base) throw new Error("The example data has no roadmap")

const renderValue = (en: string) =>
  renderWithLanguage(OurValue, {
    props: {
      meta: {
        ...base.meta,
        vision: { en: "Not shown here", cy: "" },
        serviceDescription: { en, cy: "" },
      },
    },
  })

afterEach(() => {
  resetTestNavigation()
})

describe("OurValue", () => {
  it('shows the service description under "Our value", without the vision', () => {
    renderValue("What it does")
    expect(screen.getByRole("region", { name: "Our value" })).toBeTruthy()
    expect(screen.getByText("What it does")).toBeTruthy()
    expect(screen.queryByText("Not shown here")).toBeNull()
  })

  it("renders nothing when the service description is blank", () => {
    const { container } = renderValue("")
    expect(container.children).toHaveLength(0)
    expect(container.textContent).toBe("")
  })
})
