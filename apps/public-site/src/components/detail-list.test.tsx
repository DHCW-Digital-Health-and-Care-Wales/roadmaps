// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import type { OutlineLine, Outlines } from "../lib/types"
import { DetailList } from "./detail-list"
import { LanguageProvider } from "./language-provider"

const outline = (...lines: [number, string][]): OutlineLine[] =>
  lines.map(([level, text]) => ({ level, text }))

const english = outline([0, "Parent"], [1, "Child"], [0, "Sibling"])

/** The list as rendered: each item's own text, then its nested items. */
interface Shown {
  text: string
  children: Shown[]
}

const shown = (list: Element | null): Shown[] =>
  Array.from(list?.children ?? []).map((li) => ({
    text: li.firstChild?.textContent ?? "",
    children: shown(li.querySelector(":scope > ul")),
  }))

const renderIn = (lang: "en" | "cy", details: Outlines) => {
  window.history.replaceState(null, "", `/product-roadmaps/${lang}/`)
  const { container } = render(
    <LanguageProvider>
      <DetailList details={details} />
    </LanguageProvider>,
  )
  return container.querySelector("ul")
}

afterEach(() => {
  cleanup()
  window.history.replaceState(null, "", "/")
})

describe("DetailList", () => {
  const parentChildSibling = [
    { text: "Parent", children: [{ text: "Child", children: [] }] },
    { text: "Sibling", children: [] },
  ]

  it("nests each line under the shallower line above it, in English", () => {
    const list = renderIn("en", {
      en: english,
      cy: outline([0, "Un"]),
    })
    expect(shown(list)).toEqual(parentChildSibling)
    expect(list?.getAttribute("lang")).toBeNull()
  })

  it("shows the Welsh outline in Welsh, however its lines differ from the English", () => {
    const list = renderIn("cy", {
      en: english,
      cy: outline([0, "Un"], [0, "Dau"], [1, "Tri"], [2, "Pedwar"]),
    })
    expect(shown(list)).toEqual([
      { text: "Un", children: [] },
      {
        text: "Dau",
        children: [
          { text: "Tri", children: [{ text: "Pedwar", children: [] }] },
        ],
      },
    ])
    expect(list?.getAttribute("lang")).toBeNull()
  })

  it("shows the English outline whole, marked as English, in Welsh with no Welsh outline", () => {
    const list = renderIn("cy", { en: english, cy: [] })
    expect(shown(list)).toEqual(parentChildSibling)
    expect(list?.getAttribute("lang")).toBe("en")
    expect(list?.querySelectorAll("[lang]")).toHaveLength(0)
  })
})
