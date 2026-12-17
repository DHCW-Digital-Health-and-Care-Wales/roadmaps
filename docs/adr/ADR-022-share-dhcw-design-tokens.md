# ADR-022: Share DHCW design tokens at build time and review visual changes separately

- Status: Accepted (owner, STY-199 D2–D7, STY-099 D9 and D11–D12); supersedes ADR-010's
  manual source, tier locations, upgrade rule and dark-mode premise only.
  Its editor theme safeguards, visual rules and amendments stand.
- Date: 2026-12-16

## Context

[ADR-010](ADR-010-align-the-ui-with-the-dhcw-design-system.md) checked an editor
copy against a GitHub tag. The public site has a separate palette. DHCW now
publishes named values, but the [initial comparison](../backlog/_archive/EPC-031-design-system-alignment/STY-199-agree-the-token-source.md#source-comparison)
shows why neither copying matching colours nor following every upstream change
works: one blue serves several purposes, and even a familiar font name can
change which face a reader sees.

## Decision

**Share values and their meaning, not components.** Pin `dhcw-design-system`
exactly from npm, starting at `1.8.0`. One workspace package,
`packages/design-tokens`, generates CSS custom properties at build time from
selected `src/tokens/{colours,typography,spacing}.tokens.json` entries. The
release is authoritative, not a second editable palette. Share primitives and
DHCW's semantic roles. Both apps use the specified role by default, including
`nhswales-focus-colour` (`#ffeb3b`) with a contrasting dark part. App themes
can add roles; overriding a DHCW role, including for staff density, needs a
reason and owner approval.

This replaces the copy and pin instructions in _Port, don't load_ and the
single-file ownership in _Two token tiers_. Keep primitives out of components,
colour literals in primitives and the editor's locked semantic utilities.
Neither app loads DHCW Sass, global styles, scripts or macros. Shared CSS needs
no reset, Tailwind or browser script. The apps keep separate headers, footers
and language controls: public links work without JavaScript; staff retain their
remembered choice.

**Distinguish gaps from choices.** Automatically compare each upstream copy
missing from JSON with its named source in the same release. A changed or
missing source must fail with the local name and upstream reference. Keep
intentional differences local and tested instead of asserting upstream equality.
In particular, keep the editor's monospace stack and both tested themes.
_Dark mode stays_ still applies: DHCW now ships `colours.dark.tokens.json`, but
labels it a placeholder, neither agreed nor user-tested. It is comparison
material, not a supported substitute.

### Review and adoption

1. **Compare monthly and on every upgrade**, including grouped dependency
   updates. The maintainer compares the pin with the latest published release
   (the proposed version for an upgrade) and both apps with upstream. Start
   with the initial comparison and the last approved exceptions. Trace each
   role through aliases to its uses in every theme and responsive state.
   Include new, renamed, changed and removed entries, previously missing
   component values, experimental sources and component patterns such as button
   geometry and notice spacing. Record versions, old and new references and
   values, affected uses, local values, reasons and responsible app, even for
   retained differences. Group identical cases only if every use is accounted for.
2. **Keep the upgrade non-visual.** Check generated primitives and mappings
   independently against the pin, and resolved shared and local roles against
   each app's approved baseline. Reject broken references or unexpected changes.
   If upstream moves, track its new value and preserve the approved rendering
   as an explicit temporary exception, still under contrast checks. A pin
   change cannot approve a new baseline. STY-200 D3 and STY-201 D3 describe
   the checks for generated roles and component copies respectively.
3. **Adopt separately.** For each review with actionable differences, open
   one separate PR covering both apps. Show old and proposed values, affected
   uses and paired before/after screenshots on the same data in English and
   Welsh, desktop and phone, including both editor themes. Check focus, contrast,
   reflow and the public site's no-script behaviour and budgets. Adopt each
   difference or explain the trade-off in retaining it. The owner approves
   the finished visuals and every retained exception before merge. Carry those
   exceptions into the next review.

## Consequences

STY-200 supplies generation, drift checks and the upgrade procedure. Until
STY-201 switches the editor without changing its appearance, keep the GitHub
pin and its Sass checks in place. Review proposed updates but leave that bump
out of grouped dependency PRs rather than updating copied values to pass the
drift test. This takes precedence over the old upgrade steps in
`apps/editor/src/styles/AGENTS.md`, which STY-201 replaces.

STY-099 is the first adoption round against 1.8.0: the
owner tries and chooses density and focus treatments **before** full adoption,
then reviews the cross-app PR. Neither step shares a React shell.

This buys one source at the cost of maintaining the adapter and reviewing
exceptions. It does not decide CSS tooling. Both apps keep Tailwind through
STY-099. STY-202–STY-205 move only the public site, preserving that baseline.
[ADR-005](ADR-005-ui-stack-shadcn-base-ui-tailwind-v4.md) still requires Tailwind
in the editor. See [EPC-031's sequencing](../backlog/EPC-031-design-system-alignment/README.md#sequencing)
for the prerequisites to STY-206.
