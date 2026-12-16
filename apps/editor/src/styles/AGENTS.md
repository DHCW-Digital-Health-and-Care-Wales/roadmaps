# apps/editor/src/styles — design tokens

`apps/editor/src/styles/globals.css` holds the app's whole theme: DHCW's design system
ported as tokens, never loaded (ADR-010). Its header comment names the three tiers;
`apps/editor/src/styles/tokens.test.ts` and `apps/editor/src/styles/contrast.test.ts`
hold them.

- Use a `--nhsw-*` or `--app-dark-*` primitive only inside
  `apps/editor/src/styles/globals.css`; everything else uses semantic tokens and the
  utilities the theme generates from them.
- Copy a new `--nhsw-*` value from the pinned release
  (`apps/editor/node_modules/dhcw-design-system`) into the `@source` group of its file,
  with its reference as the trailing comment: the Sass variable
  (`$nhswales-link-colour`) or the block and property (`&--grey color`,
  `@mixin nhsw-button-base border-radius`). The drift test reads the value from there.
- Give a new semantic token, a tint or hover included (lint rejects opacity modifiers), a
  `var()` of a primitive, in `:root` and, where it differs, `.dark`, and add its text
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

1. `pnpm --filter @roadmaps/editor add -D "dhcw-design-system@github:DHCW-Digital-Health-and-Care-Wales/dhcw-design-system#v<x.y.z>"`,
   an exact tag (DHCW is not on the npm registry).
2. `pnpm editor:test src/styles`. Each failing primitive names its new value, or a
   reference DHCW moved: update the value, or the `@source` and reference.
3. Compare the two tags' `src/tokens/`, `src/foundations/`, `src/utilities/` and
   `src/components/content/_tag.scss` on GitHub for values the app does not copy yet, and
   copy those it should.
4. Re-run the contrast test: a changed DHCW colour can break a dark pair, which an
   `--app-dark-*` value then fixes.
5. Publish before/after screenshots if the look changed.
