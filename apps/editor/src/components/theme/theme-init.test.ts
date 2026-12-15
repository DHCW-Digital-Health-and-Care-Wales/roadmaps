import { afterEach, describe, expect, it, vi } from "vitest"

import indexHtml from "../../app.html?raw"
import themeInit from "../../../public/theme-init.js?raw"

import { applyTheme, THEME_STORAGE_KEY } from "./theme-preference"

/**
 * `public/theme-init.js` applies the stored theme before first paint (no bundle has loaded
 * yet), so a Product Lead who chose dark never sees the page flash light. It is a file of
 * its own, not inline, so the editor's CSP allows no unhashed inline script (STY-118 D6). It cannot
 * import the key or the class the app uses, so it repeats them; a rename on one side fails
 * here, not in a browser nobody watches.
 */
describe("the no-flash theme script", () => {
  afterEach(() => {
    document.documentElement.classList.remove("dark")
    localStorage.clear()
    vi.restoreAllMocks()
  })

  const run = () => {
    // The script's own text, run by jsdom as the browser runs a classic script.
    const script = document.createElement("script")
    script.textContent = themeInit
    document.head.append(script)
    script.remove()
  }

  it("adds the class the app's dark theme adds when dark is stored", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark")
    const expected = document.implementation.createHTMLDocument()
    applyTheme("dark", expected)

    run()

    expect([...document.documentElement.classList]).toEqual([
      ...expected.documentElement.classList,
    ])
  })

  it.each([["light"], [null]])("keeps light when %s is stored", (stored) => {
    if (stored) localStorage.setItem(THEME_STORAGE_KEY, stored)

    run()

    expect(document.documentElement.classList.contains("dark")).toBe(false)
  })

  it("keeps light when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError")
    })
    // A classic script's uncaught error goes to the window, not to the caller.
    const errors: unknown[] = []
    const onError = (event: ErrorEvent) => {
      event.preventDefault()
      errors.push(event.error)
    }
    window.addEventListener("error", onError)

    run()
    window.removeEventListener("error", onError)

    expect(errors).toEqual([])
    expect(document.documentElement.classList.contains("dark")).toBe(false)
  })

  it("runs from the document's head, blocking, before the app's module", () => {
    const doc = new DOMParser().parseFromString(indexHtml, "text/html")
    const scripts = [...doc.querySelectorAll("script")]
    const themeScript = doc.head.querySelector(
      'script[src="%sveltekit.assets%/theme-init.js"]',
    )

    expect(themeScript).not.toBeNull()
    expect(themeScript?.hasAttribute("async")).toBe(false)
    expect(themeScript?.hasAttribute("defer")).toBe(false)
    expect(themeScript?.getAttribute("type")).toBeNull()
    expect(scripts.indexOf(themeScript as HTMLScriptElement)).toBe(0)
    // No inline script is left for the CSP to refuse.
    expect(scripts.filter((script) => !script.hasAttribute("src"))).toEqual([])
  })
})
