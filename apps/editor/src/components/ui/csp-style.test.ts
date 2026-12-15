import { describe, expect, it } from "vitest"

import { cssomStyle, stripStyleProp } from "./csp-style"

describe("stripStyleProp", () => {
  it("omits style while preserving every other prop", () => {
    const props = {
      id: "menu-1",
      role: "menu",
      style: "position: fixed; left: 0px;",
    }
    expect(stripStyleProp(props)).toEqual({ id: "menu-1", role: "menu" })
    expect("style" in stripStyleProp(props)).toBe(false)
  })
})

describe("cssomStyle", () => {
  it("applies CSS declarations and custom properties via CSSOM and cleans them up", () => {
    const el = document.createElement("div")
    const cleanup = cssomStyle(
      "position: fixed; left: 12px; --bits-floating-anchor-width: 80px; z-index: 50 !important;",
    )(el)

    expect(el.style.getPropertyValue("position")).toBe("fixed")
    expect(el.style.getPropertyValue("left")).toBe("12px")
    expect(el.style.getPropertyValue("--bits-floating-anchor-width")).toBe(
      "80px",
    )
    expect(el.style.getPropertyPriority("z-index")).toBe("important")

    cleanup?.()
    expect(el.style.getPropertyValue("position")).toBe("")
    expect(el.style.getPropertyValue("--bits-floating-anchor-width")).toBe("")
    expect(el.style.getPropertyValue("z-index")).toBe("")
  })

  it("supports style records with camelCase keys", () => {
    const el = document.createElement("div")
    const cleanup = cssomStyle({
      pointerEvents: "auto",
      "--bits-width": "120px",
    })(el)

    expect(el.style.getPropertyValue("pointer-events")).toBe("auto")
    expect(el.style.getPropertyValue("--bits-width")).toBe("120px")

    cleanup?.()
    expect(el.style.getPropertyValue("pointer-events")).toBe("")
  })

  it("handles whitespace and case variations around !important", () => {
    const el = document.createElement("div")
    const cleanup = cssomStyle(
      "z-index: 50 ! important; opacity: 0.5!IMPORTANT; top: !important;",
    )(el)

    expect(el.style.getPropertyValue("z-index")).toBe("50")
    expect(el.style.getPropertyPriority("z-index")).toBe("important")
    expect(el.style.getPropertyValue("opacity")).toBe("0.5")
    expect(el.style.getPropertyPriority("opacity")).toBe("important")
    expect(el.style.getPropertyValue("top")).toBe("")

    cleanup?.()
  })

  it("ignores invalid CSS property names in both string and record forms", () => {
    const el = document.createElement("div")
    const cleanup = cssomStyle(
      "position: fixed; bad name: red; --: 1px; 123invalid: 4px; --valid_custom-1: 8px;",
    )(el)

    expect(el.style.getPropertyValue("position")).toBe("fixed")
    expect(el.style.getPropertyValue("--valid_custom-1")).toBe("8px")
    expect(el.style.length).toBe(2)
    cleanup?.()

    const el2 = document.createElement("div")
    const cleanup2 = cssomStyle({
      left: "10px",
      "bad key": "red",
      "--": "1px",
      "foo[0]": "bar",
      "--ok_var-2": "20px",
    })(el2)

    expect(el2.style.getPropertyValue("left")).toBe("10px")
    expect(el2.style.getPropertyValue("--ok_var-2")).toBe("20px")
    expect(el2.style.length).toBe(2)
    cleanup2?.()
  })
})
