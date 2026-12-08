import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { localiseMarked, resolve } from "./localised"

describe("resolve", () => {
  it("reports when it falls back to English", () => {
    expect(resolve({ en: "Hello", cy: "" }, "cy")).toEqual({
      text: "Hello",
      lang: "en",
    })
    expect(resolve({ en: "Hello", cy: "  " }, "cy").lang).toBe("en")
    expect(resolve({ en: "Hello", cy: "Helo" }, "cy")).toEqual({
      text: "Helo",
      lang: "cy",
    })
  })
})

describe("localiseMarked", () => {
  it.each([
    ["Welsh on a Welsh page", { en: "Hello", cy: "Helo" }, "cy", "Helo"],
    ["English on an English page", { en: "Hello", cy: "Helo" }, "en", "Hello"],
    [
      "English shown in place of Welsh, marked",
      { en: "Hello", cy: "" },
      "cy",
      '<span lang="en">Hello</span>',
    ],
  ] as const)("is %s", (_case, value, lang, html) => {
    expect(renderToStaticMarkup(localiseMarked(value, lang))).toBe(html)
  })
})
