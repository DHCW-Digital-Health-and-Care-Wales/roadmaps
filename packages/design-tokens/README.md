# Shared DHCW design tokens

`@roadmaps/design-tokens/tokens.css` exports only `:root` custom properties.
Both apps import it before their local theme rules in `apps/editor/src/styles/globals.css`
and `apps/public-site/src/index.css`.
Use `--dhcw-<upstream name>` in theme mappings, not `--dhcw-source-*` in
components. For example, `--dhcw-nhsw-colour-input-border` follows
`--dhcw-nhswales-secondary-border-colour`, not the decorative grey border.
Pair `--dhcw-nhswales-focus-colour` with a contrasting dark part.

`sources.ts` selects names from the npm release's light colour, spacing and
typography JSON. The generator preserves aliases, dimensions, numeric weights
and font order. It does not infer roles from matching values. Commit `tokens.css`
so even `pnpm install --frozen-lockfile --filter @roadmaps/public-site` can
use it without installing this package's tools. For the editor use
`pnpm install --frozen-lockfile --filter '@roadmaps/editor...'` as in Docker:
the ellipsis includes `@roadmaps/api-types`' `zod` dependency. `pnpm build`
regenerates in memory and rejects stale CSS; neither app has to build first.

When deliberately adding or changing an app-local role, update just its
entries in `approved.json` in the same PR and run `pnpm design-tokens:check`.
Overriding a DHCW role needs a reason and owner approval (ADR-022).
Do not change the baseline in a pin upgrade.

## Review monthly and on each upgrade

First, check `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` and remove
any DHCW exclusion whose seven-day wait has ended.

1. Compare the exact pin with `npm view dhcw-design-system version` or the
   version proposed by Dependabot. In separate scratch
   directories run `npm pack --ignore-scripts dhcw-design-system@<version>`
   and unpack each archive. Diff `tokens`, `foundations`, `utilities` and `components`
   under `package/src`. Include added, renamed and removed values,
   previously missing component values, the experimental dark theme and
   patterns such as button geometry and alert spacing. Check for a standalone
   token stylesheet before extending this adapter. Compare the
   [editor logo and icon](../../apps/editor/src/assets/dhcw/README.md) with
   `package/dist/assets/` or, if absent, the matching GitHub tag's `preview/assets/`.
   Review any replacement separately from the pin change.
2. Start with [STY-199's comparison](../../docs/backlog/_archive/EPC-031-design-system-alignment/STY-199-agree-the-token-source.md#source-comparison)
   and [STY-099's exceptions](../../docs/backlog/_archive/EPC-029-public-site-dhcw-design-tokens/STY-099-the-public-site-takes-the-dhcw-design-tokens.md#exception-register).
   For each role follow references through
   `tokens.css`, `apps/editor/src/styles/globals.css` and
   `apps/public-site/src/index.css` to editor utilities, public CSS Modules,
   components and responsive states in both themes where supported. Search for
   each alias, not just hex values. Record both versions, old and new references
   and values, every affected use, local value, responsible app and rationale
   for each difference, even if retained.
3. For an upgrade, from the workspace root:

   ```sh
   pnpm --filter @roadmaps/design-tokens add -DE 'dhcw-design-system@<version>'
   pnpm design-tokens:generate
   git diff -- packages/design-tokens/tokens.css
   pnpm design-tokens:check
   pnpm editor:test src/styles
   ```

   Use a concrete version, not a range. Wait seven days after publication:
   the owner's exception for 1.8.0 does not authorise another exclusion.
   Dependabot proposes DHCW updates separately so regeneration does not
   hold up other packages.
   Resolve missing names, collisions, unsupported shapes or broken aliases
   against the release; never patch the generated file or substitute defaults.
   Commit the manifest, lockfile and regenerated CSS together.

4. The Repository job runs `pnpm repo:test`, including the focused
   `design-tokens:check` tests. They compare the exported CSS to the JSON
   independently of regeneration, then resolve shared and local roles against
   `approved.json`. That file is **test evidence, not generator input**.
   `shared` applies to both apps, with the app's light values and then its
   dark, folded navigation or `tablet` differences layered on top. The check
   follows `var()` references, including in composite values; it does not
   evaluate layout calculations or replace browser and contrast checks.
   Extend the checked scopes when adding a theme or responsive override.
   `editor-components.test.ts` also compares each `--nhsw-*` copy with the
   Sass file and declaration named in `globals.css`. Check the dashboard
   active colour and divider, popup shadow, backdrop and radius against
   the JSON again before updating a moved reference. Compare button height,
   gaps and pressed states with `_button-base.scss` and `_button.scss`, and
   notice borders and padding with `_notification-banner.scss` and
   `_warning-callout.scss`; equality of individual values cannot check these.
5. A bump must not change the baseline. If a role moves, keep the new
   upstream value in generated CSS and explicitly override the affected
   role in each app's theme with the last approved value. In the editor put
   that value in an `--app-held-*` primitive on `:root`. For a changed
   component copy, keep `--nhsw-*` tracking the new source and point the
   editor role at the held value, e.g. `--sidebar-accent: var(--app-held-sidebar-accent)`.
   Record this temporary deviation, remove it on adoption, and
   check aliases, both focus colours, and contrast again. Include the editor's
   local dark colours, monospace stack, compact type and spacing in the review.

For actionable differences open **one separate adoption PR for both apps**.
Follow [ADR-022](../../docs/adr/ADR-022-share-dhcw-design-tokens.md#review-and-adoption):
show old and proposed values, uses, paired English and Welsh desktop and phone
screenshots on identical data, both editor themes, focus, contrast, reflow,
public no-script behaviour and budgets. Update only the affected baseline
entries there. The owner approves the visuals and each retained deviation
before merge. Carry the exceptions into the next review.
