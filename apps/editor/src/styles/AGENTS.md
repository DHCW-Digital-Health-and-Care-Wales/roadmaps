# apps/editor/src/styles — design tokens

- Map `--dhcw-*` roles by purpose, not matching value, in
  `apps/editor/src/styles/globals.css` (ADR-022). Components use only the editor's
  semantic utilities (ADR-010).
- For a component value absent from DHCW's JSON, copy it as `--nhsw-*` under
  `@source` with its path in the npm release. Give the Sass variable or the block
  and property as a trailing comment, as `packages/design-tokens/editor-components.test.ts`
  reads both references.
- Give a new semantic token, a tint or hover included, a `var()` of a shared role
  or local primitive in `:root` and, where it differs, `.dark`. Add its text (4.5:1)
  or control and focus (3:1) pairs to `apps/editor/src/styles/contrast.test.ts`.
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
