import AxeBuilder from "@axe-core/playwright"
import { expect, type Page } from "@playwright/test"
import { expectTheme, type Theme } from "./look"

/** WCAG 2.2 A and AA rules. */
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]

export async function expectNoAxeViolations(
  page: Page,
  theme: Theme,
  { only }: { only?: string } = {},
) {
  await expectTheme(page, theme)
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS)
  if (only) builder = builder.include(only)
  const { violations } = await builder.analyze()
  const summary = violations.map(({ id, nodes }) => ({
    id,
    targets: nodes.map(({ target }) => target.join(" ")),
  }))
  expect(summary).toEqual([])
}
