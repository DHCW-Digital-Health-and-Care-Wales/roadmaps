# Shared DHCW design tokens

The editor and public site share colours, spacing and typography from the
[DHCW design system](https://github.com/DHCW-Digital-Health-and-Care-Wales/dhcw-design-system).
They use the same values without loading DHCW’s stylesheets or sharing components.

## Use a token

Both apps import `@roadmaps/design-tokens/tokens.css` before their own styles.
Map a named DHCW role in the [editor theme](../../apps/editor/src/styles/globals.css)
or [public site theme](../../apps/public-site/src/index.css). Use the app’s role
in components, not a `--dhcw-source-*` value.

Choose by purpose, not colour. For example, use `--dhcw-nhsw-colour-input-border`
for an input, not the lighter decorative border. Pair the yellow focus colour
with a contrasting dark edge.

[sources.ts](sources.ts) selects tokens from the pinned npm release.
[tokens.css](tokens.css) is generated and committed so either app can build
independently. [approved.json](approved.json) records the values each app should
render. It’s a test baseline, not an input to the generator.

## Review monthly and on each upgrade

**Updating the package and changing what people see are separate decisions.**
Start with the [source comparison](../../docs/backlog/_archive/EPC-031-design-system-alignment/STY-199-agree-the-token-source.md#source-comparison)
and [approved exceptions](../../docs/backlog/_archive/EPC-029-public-site-dhcw-design-tokens/STY-099-the-public-site-takes-the-dhcw-design-tokens.md#exception-register).

### Compare releases

Compare the [current pin](package.json) with `npm view dhcw-design-system version`
or the proposed update. Use `npm pack --ignore-scripts dhcw-design-system@<version>`
in separate directories and unpack each release.

Check `tokens`, `foundations`, `utilities` and `components` under `package/src`
for new, changed, renamed or removed values. Include the experimental dark palette,
component values missing from JSON, button geometry and notice spacing. Compare
the [editor branding](../../apps/editor/src/assets/dhcw/README.md) separately.

Follow aliases through both themes to each use, including responsive states.
Record the versions, old and new references and values, affected uses and the
reason each app differs, even where you keep the difference.

### Update the pin

Wait seven days after release. Remove expired DHCW exceptions from
[pnpm-workspace.yaml](../../pnpm-workspace.yaml). From the repository root,
replace `<version>` with the exact release:

```sh
pnpm --filter @roadmaps/design-tokens add -DE 'dhcw-design-system@<version>'
pnpm design-tokens:generate
git diff -- packages/design-tokens/tokens.css
pnpm design-tokens:check
pnpm editor:test src/styles
```

Fix broken aliases or missing names at the source mapping, never in generated CSS.
If a value changes, keep the new upstream value and explicitly preserve the
approved appearance in each affected app. In the editor, use an `--app-held-*`
value for the local role so `--nhsw-*` copies still match their source.
Document the exception and recheck contrast. Commit the manifest, lockfile and
generated CSS together. **Leave `approved.json` unchanged.**

### Adopt visual changes

Open one separate PR for both apps. Show the affected values and uses with
before and after screenshots on the same data in English and Welsh, on desktop
and phone, including both editor themes. Check focus, contrast, reflow and the
public site’s performance budgets and pages without JavaScript.

Remove temporary overrides you no longer need and update only the affected
baseline entries. The owner approves the visuals and any remaining exceptions
under [ADR-022](../../docs/adr/ADR-022-share-dhcw-design-tokens.md#review-and-adoption).
