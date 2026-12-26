import { expect, type Locator, type Page } from "@playwright/test"

import { openMenu } from "./menus"

export type Theme = "light" | "dark"
export const THEMES = ["light", "dark"] as const satisfies readonly Theme[]

export type Language = "en" | "cy"

/** Starts the page in `theme`, as if the user had chosen it earlier. */
export async function useTheme(page: Page, theme: Theme) {
  await page.addInitScript((value) => {
    localStorage.setItem("roadmaps.theme", value)
  }, theme)
}

/** The page is in `theme`: the root carries the `dark` class in the dark theme alone. */
export async function expectTheme(page: Page, theme: Theme) {
  const html = page.locator("html")
  await (theme === "dark"
    ? expect(html).toHaveClass(/\bdark\b/)
    : expect(html).not.toHaveClass(/\bdark\b/))
}

/** Starts the page in `language`, as if the user had chosen it earlier. */
export async function useLanguage(page: Page, language: Language) {
  await page.addInitScript((value) => {
    localStorage.setItem("roadmaps.language", value)
  }, language)
}

/** Switches the page to `language` from the header's menu, and returns once it has gone. */
export async function switchLanguage(page: Page, language: Language) {
  const [trigger, choice] =
    language === "cy"
      ? ["Language English", "Cymraeg"]
      : ["Iaith Cymraeg", "English"]
  const menu = await openMenu(page.getByRole("button", { name: trigger }))
  await menu.getByRole("menuitemradio", { name: choice }).click()
  await expect(menu).toBeHidden()
}

/**
 * The colour a semantic token such as `--header` resolves to in the page's current
 * theme, written as the browser computes colours (`rgb(…)`), so it compares with a
 * computed style. Read from the stylesheet's custom property: a style assertion holds
 * the token, never a copy of its value.
 */
export function tokenColour(page: Page, token: `--${string}`): Promise<string> {
  return page.evaluate((name) => {
    const root = document.documentElement
    if (!getComputedStyle(root).getPropertyValue(name).trim()) {
      throw new Error(`${name} is not defined on the page`)
    }
    // A probe resolves `var()` and any colour function to the used value.
    const probe = document.createElement("span")
    probe.style.color = `var(${name})`
    root.append(probe)
    const colour = getComputedStyle(probe).color
    probe.remove()
    return colour
  }, token)
}

/** The raw value of a custom property on the page, e.g. a font stack. */
export function tokenValue(page: Page, token: `--${string}`): Promise<string> {
  return page.evaluate((name) => {
    const value = getComputedStyle(document.documentElement)
      .getPropertyValue(name)
      .trim()
    if (!value) throw new Error(`${name} is not defined on the page`)
    return value
  }, token)
}

// DHCW's yellow focus indicator (ADR-010), in the colours of the focus tokens.

export interface FocusColours {
  /** `--focus`: the yellow. */
  focus: string
  /** `--focus-foreground`: the dark text, inner ring and bar. */
  text: string
}

/** The three focus utilities of src/styles/globals.css. */
export type Indicator = "fill" | "link" | "ring"

export async function focusColours(page: Page): Promise<FocusColours> {
  return {
    focus: await tokenColour(page, "--focus"),
    text: await tokenColour(page, "--focus-foreground"),
  }
}

/**
 * Which focus utility an element's computed style matches, or null. With `ancestors`, the
 * nearest of that many ancestors may carry it instead, as a card's ring does for its
 * stretched title link.
 */
export function indicatorOf(
  locator: Locator,
  colours: FocusColours,
  ancestors = 0,
): Promise<Indicator | null> {
  return locator.evaluate(
    (element, { colours: { focus, text }, ancestors }) => {
      let current: Element | null = element
      for (let depth = 0; current && depth <= ancestors; depth += 1) {
        const style = getComputedStyle(current)
        const filled = style.backgroundColor === focus && style.color === text
        // Buttons and links: yellow fill, dark text, a 2px dark bottom bar (focus-fill).
        if (filled && style.boxShadow === `${text} 0px 2px 0px 0px`)
          return "fill"
        // Text links: the same fill with a 4px bar under every line (focus-link).
        if (filled && style.boxShadow === `${text} 0px 4px 0px 0px`)
          return "link"
        // Cards: a 3px yellow outline outside a 2px dark inner ring (focus-ring).
        if (
          `${style.outlineColor} ${style.outlineStyle} ${style.outlineWidth}` ===
            `${focus} solid 3px` &&
          style.boxShadow === `${text} 0px 0px 0px 2px inset`
        )
          return "ring"
        current = current.parentElement
      }
      return null
    },
    { colours, ancestors },
  )
}
