import AxeBuilder from "@axe-core/playwright"
import { expect, type Page } from "@playwright/test"
import { expectTheme, type Theme } from "./look"

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]

export async function expectNoAxeViolations(
  page: Page,
  theme: Theme,
  { menuOpen = false }: { menuOpen?: boolean } = {},
) {
  await expectTheme(page, theme)
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS)
  // Base UI's focus guards, tabbable while a menu is open (accessibility.spec.ts).
  if (menuOpen) builder = builder.exclude("[data-base-ui-focus-guard]")
  const { violations } = await builder.analyze()
  expect(
    violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target }) => target.join(" ")),
    })),
  ).toEqual([])
}
