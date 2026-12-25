import AxeBuilder from "@axe-core/playwright"
import { expect, type Page } from "@playwright/test"
import { expectTheme, type Theme } from "./look"

/** WCAG 2.2 A and AA rules. */
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]

export async function expectNoAxeViolations(
  page: Page,
  theme: Theme,
  {
    only,
    menuOpen = false,
  }: {
    only?: string
    /**
     * A menu is open: Base UI's focus guards, hidden and tabbable while it is, return
     * focus to its trigger. axe passes them only when something covers the screen's
     * centre, its sign of a modal open, so a trigger scrolled to the centre (as two
     * columns of cards beside the navigation put a Move button, STY-054) fails them.
     */
    menuOpen?: boolean
  } = {},
) {
  await expectTheme(page, theme)
  let builder = new AxeBuilder({ page })
    // Every rule still runs, and every violation is listed. Only those are read, so the
    // report keeps one element for each rule that passes: its last step is shorter.
    .options({ resultTypes: ["violations"] })
    .withTags(WCAG_TAGS)
  if (only) builder = builder.include(only)
  if (menuOpen) builder = builder.exclude("[data-base-ui-focus-guard]")
  const { violations } = await builder.analyze()
  const summary = violations.map(({ id, nodes }) => ({
    id,
    targets: nodes.map(({ target }) => target.join(" ")),
  }))
  expect(summary).toEqual([])
}
