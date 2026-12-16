# apps/editor/src/styles — design tokens

`apps/editor/src/styles/globals.css` holds the editor's theme over the shared DHCW
tokens (ADR-010, ADR-022). `apps/editor/src/styles/tokens.test.ts` and
`apps/editor/src/styles/contrast.test.ts` check its tiers and contrast.

- Use a `--dhcw-*` role or a `--nhsw-*`, `--app-dark-*` or `--app-held-*` primitive only inside
  `apps/editor/src/styles/globals.css`; everything else uses semantic tokens and the
  utilities the theme generates from them.
- Copy a new `--nhsw-*` component value absent from JSON from the pinned release
  (`packages/design-tokens/node_modules/dhcw-design-system`) into the `@source` group of its file,
  with its reference as the trailing comment: the Sass variable
  (`$nhsw-dashboard-nav-active`) or the block and property
  (`@mixin nhsw-button-base border-radius`). The drift test in
  `packages/design-tokens/editor-components.test.ts` (`pnpm design-tokens:check`)
  reads the value from there.
- Give a new semantic token, a tint or hover included (lint rejects opacity modifiers), a
  `var()` of a shared role or primitive, in `:root` and, where it differs, `.dark`, and add its text
  (4.5:1) or control and focus (3:1) pairs to `apps/editor/src/styles/contrast.test.ts`.
  Add an `--app-dark-*` primitive only when no DHCW colour passes on navy.
- Add any new type, shadow or focus name to `apps/editor/src/lib/utils.ts`, so `cn`
  merges it as a size rather than a colour. Never name a shadow after a colour token:
  `shadow-popover` already sets the shadow's colour.
- The design lint rules live in `apps/editor/build/design-token-lint.ts` (tokens, focus
  and inline styles) and `apps/editor/build/primitive-restyle-lint.ts` (primitive
  ownership); a changed rule changes a line under
  `apps/editor/build/fixtures/design-token-lint/` or
  `apps/editor/build/fixtures/primitive-restyle-lint/`, whose test proves each message.
  Their one exception is `RoadmapSwatch`'s data colour, which
  `apps/editor/build/lint-exceptions.test.ts` lists.

## Upgrading the DHCW pin

Follow `packages/design-tokens/README.md` for monthly reviews, pin upgrades and
changes to the approved baseline. Keep visual adoption separate from the upgrade.
