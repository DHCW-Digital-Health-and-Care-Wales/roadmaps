import stylelint from "stylelint"
import { expect, it } from "vitest"
import siteStyles from "./module-style-lint.ts"

async function lint(
  code: string,
  codeFilename = "src/product-card.module.css",
) {
  const { results } = await stylelint.lint({
    code,
    codeFilename,
    config: siteStyles,
  })
  return results.flatMap((result) => result.warnings.map(({ rule }) => rule))
}

it("keeps even a specific hover below the shared focus rules", async () => {
  const hover = ".menu a:hover { background: var(--color-surface) }"
  expect(await lint(hover)).toContain("rule-nesting-at-rule-required-list")
  expect(await lint(`@layer components { ${hover} }`)).toEqual([])
})

it.each(["src/product-card.module.css", "src/index.css"])(
  "requires shared viewport queries in %s",
  async (file) => {
    const media = (query: string) =>
      lint(
        `@layer components { @media ${query} { .card { display: grid } } }`,
        file,
      )
    expect(await media("(width < 40rem)")).toContain(
      "media-feature-name-disallowed-list",
    )
    expect(await media("(max-height: 30em)")).toContain(
      "media-feature-name-disallowed-list",
    )
    expect(await media("(--typo)")).toContain("no-unknown-custom-media")
    expect(await media("(--narrow) and (hover: hover)")).toEqual([])
    expect(
      await lint("@custom-media --local (min-width: 600px);", file),
    ).toContain("at-rule-disallowed-list")
  },
)

it("allows public roles, inherited icon colour and responsive layout", async () => {
  expect(
    await lint(`
      @layer components {
        .card {
          font: var(--type-meta);
          font-weight: var(--font-weight-medium);
          color: var(--color-heading);
          background: var(--color-surface);
          border: 1px solid var(--color-border);
          box-shadow: 0 2px 0 var(--color-border), 0 0 2px var(--color-heading);
          padding: var(--spacing-card);
          &:hover { color: var(--color-action); border-color: transparent; }
          & svg { fill: none; stroke: currentColor; }
          @media (--tablet) { padding: var(--spacing-rhythm); }
        }
      }
    `),
  ).toEqual([])
})

it.each([
  "--dhcw-source-nhswales-blue-text-colour",
  "--app-category-health",
  "--color-unapproved",
])("rejects non-role %s", async (name) => {
  expect(
    await lint(`@layer components { .card { background: var(${name}) } }`),
  ).toContain("declaration-property-custom-property-allowed-list")
})

it.each([
  [
    ".card { font: 14px/20px sans-serif }",
    "declaration-property-value-allowed-list",
  ],
  [".card { font-weight: 500 }", "declaration-property-value-allowed-list"],
  [".card { font-size: 14px }", "property-disallowed-list"],
  [
    ".card { font: var(--type-meta); line-height: var(--text-title--line-height) }",
    "property-disallowed-list",
  ],
  [".card { color: CanvasText }", "value-type-custom-property-required-list"],
  [
    ".card { box-shadow: 0 2px 0 var(--color-border), 0 0 2px CanvasText }",
    "value-type-custom-property-required-list",
  ],
  [".card { color: #1b365d }", "color-no-hex"],
  [".card { border: 1px solid var(--color-border, navy) }", "color-named"],
  [".card { background: rgb(0 0 0 / 60%) }", "function-disallowed-list"],
  [
    ".card { color: color-mix(in srgb, var(--color-heading), transparent) }",
    "function-disallowed-list",
  ],
  [".card { --color-focus: var(--color-surface) }", "property-disallowed-list"],
  [".card { opacity: .5 }", "property-disallowed-list"],
  [".card { filter: opacity(.5) }", "function-disallowed-list"],
  [".card:hover { filter: brightness(.9) }", "function-disallowed-list"],
  [".card { mix-blend-mode: multiply }", "property-disallowed-list"],
  [".card { outline: none }", "property-disallowed-list"],
  [".card { box-shadow: none !important }", "declaration-no-important"],
  [".card { @apply focus:ring-0 }", "at-rule-disallowed-list"],
  [".card:focus { box-shadow: none }", "selector-pseudo-class-disallowed-list"],
  [
    ".card { &:has(a:focus-visible) { background: var(--color-surface) } }",
    "selector-pseudo-class-disallowed-list",
  ],
  [
    ".card:focus-within { color: var(--color-heading) }",
    "selector-pseudo-class-disallowed-list",
  ],
])("rejects %s", async (css, rule) => {
  expect(await lint(`@layer components { ${css} }`)).toContain(rule)
})
