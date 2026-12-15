import { describe, expect, it } from "vitest"
import { localiseMarked, resolve, resolveMarked } from "./localised"
import type { SentencePart } from "./sentence"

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

describe("resolveMarked", () => {
  it("sets lang only when English is shown on a Welsh page", () => {
    expect(resolveMarked({ en: "Hello", cy: "Helo" }, "cy")).toEqual({
      text: "Helo",
      lang: undefined,
    })
    expect(resolveMarked({ en: "Hello", cy: "" }, "en")).toEqual({
      text: "Hello",
      lang: undefined,
    })
    expect(resolveMarked({ en: "Hello", cy: "" }, "cy")).toEqual({
      text: "Hello",
      lang: "en",
    })
  })
})

describe("localiseMarked", () => {
  it.each<[string, { en: string; cy: string }, "cy" | "en", SentencePart]>([
    ["Welsh on a Welsh page", { en: "Hello", cy: "Helo" }, "cy", "Helo"],
    ["English on an English page", { en: "Hello", cy: "Helo" }, "en", "Hello"],
    [
      "English shown in place of Welsh, marked",
      { en: "Hello", cy: "" },
      "cy",
      { kind: "marked", text: "Hello", lang: "en" },
    ],
  ])("is %s", (_case, value, lang, expected) => {
    expect(localiseMarked(value, lang)).toEqual(expected)
  })
})
