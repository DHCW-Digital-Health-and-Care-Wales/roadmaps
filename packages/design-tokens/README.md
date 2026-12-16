# Shared DHCW design tokens

`@roadmaps/design-tokens/tokens.css` exports only `:root` custom properties.
Both apps resolve it from Vite without loading it yet. In STY-201 (editor)
and STY-099 (public site), remove the `accessSync` check in that app's
`vite.config.ts` and add
`@import "@roadmaps/design-tokens/tokens.css";` before local theme rules.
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
   and unpack each archive. Diff `tokens`, `foundations` and `components`
   under `package/src`. Include added, renamed and removed values,
   previously missing component values, the experimental dark theme and
   patterns such as button geometry and alert spacing. Check for a standalone
   token stylesheet before extending this adapter.
2. Start with [STY-199's comparison](../../docs/backlog/_archive/EPC-031-design-system-alignment/STY-199-agree-the-token-source.md#source-comparison)
   and the last adoption's exceptions. For each role follow references through
   `tokens.css`, `apps/editor/src/styles/globals.css` and
   `apps/public-site/src/index.css` to utilities, components and responsive
   states in both themes where supported. Search both apps for each alias and
   utility, not just hex values. Record both versions, old and new references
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
   hold up other packages. Keep the editor's GitHub pin and Sass checks
   unchanged until STY-201, even if Dependabot proposes moving the pin.
   Resolve missing names, collisions, unsupported shapes or broken aliases
   against the release; never patch the generated file or substitute defaults.
   Commit the manifest, lockfile and regenerated CSS together.

4. The Repository job runs `pnpm repo:test`, including the focused
   `design-tokens:check` tests. They compare the exported CSS to the JSON
   independently of regeneration, then resolve shared and local roles against
   `approved.json`. That file is **test evidence, not generator input**.
   `shared` applies to both apps, with the app's light values and then its
   dark, folded navigation or `sm` differences layered on top. The check
   follows `var()` references, including in composite values; it does not
   evaluate layout calculations or replace browser and contrast checks.
   Extend the checked scopes when adding a theme or responsive override.
5. A bump must not change the baseline. If a role moves, keep the new
   upstream value in generated CSS and explicitly override the affected
   role in each app's theme with the last approved value, using a local
   primitive in the editor. Record this temporary deviation and check aliases,
   both focus colours, and contrast again. Before either app imports the CSS,
   the override still belongs in its theme, not the generator.

For actionable differences open **one separate adoption PR for both apps**.
Follow [ADR-022](../../docs/adr/ADR-022-share-dhcw-design-tokens.md#review-and-adoption):
show old and proposed values, uses, paired English and Welsh desktop and phone
screenshots on identical data, both editor themes, focus, contrast, reflow,
public no-script behaviour and budgets. Update only the affected baseline
entries there. The owner approves the visuals and each retained deviation
before merge. Carry the exceptions into the next review.
