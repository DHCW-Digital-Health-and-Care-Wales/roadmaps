# Code review lenses: UI, copy and routing

Lenses for a diff touching a route, a component, copy, styles or the base path. Apply them in `../SKILL.md`'s
working order, and grade and report findings as it sets.

- **Routing and Pages (ADR-022, ADR-007).** Routes use SvelteKit 3 hash history, so deep
  links are `#/roadmaps/<id>`; the router, links (`$app/paths` / `useWorkspaceLinks()`)
  and E2E use relative URLs, never an absolute `/path` that ignores the base. The build
  base path comes from `resolveBasePath` (`/roadmaps/` in CI, `/` locally); assets,
  `apps/editor/src/app.html` references, the theme script (`public/theme-init.js`) and any `fetch` of a static
  file must work under both. Route modules stay thin and delegate to feature
  pages; files in `apps/editor/src/routes/` become routes, so tests do not live there.
  Check params are validated (an unknown or malformed `roadmapId` renders the
  not-found state, not a crash), that links keep working on reload, and that
  workflow changes keep least-privilege permissions, pinned action SHAs and a
  deploy only from `main` (`actionlint` clean).
- **Live regions.** Trace each `role=status`, `role=alert` and `aria-live`
  region (page notices, the session warning's announcements) through every
  change of state. Check that a polite region is in the accessibility tree
  before its news comes: not in a closed drawer's or dialog's portal, nor
  outside an open modal, where `hideModalBackground` hides background subtrees
  except active `[aria-live]` regions.
  News leaves the region text to speak, an emptying included (it says none is
  left rather than clearing). To an `sr-only` announcer, a swapped visible
  entry or a language switch is not news: it keeps the text it said. A
  repeated message is spoken again through a new node in a mounted region (a
  `{#key ...}` block), or a remounted alert.
- **Localisation and copy (ADR-008).** UI copy comes from catalogue keys
  mapped from codes (``t(`errors.${error.kind}`)``,
  ``t(`auth.status.${state.status}`)``); domain and infrastructure emit codes,
  never prose, and `AppError.message` is diagnostics, never rendered. Check
  plural keys (`_one`/`_other` in English; all six Welsh forms) and that
  `t("…", { count })` passes `count`, copy is not assembled by concatenation or
  by branching on English text, `<html lang>`/`document.title` stay in sync,
  stored language preference handling is try/catch-wrapped, and a rendered
  error is never an error object or its `message`. Welsh text is
  machine-assisted: flag a clearly wrong or untranslated string.
- **Styling and accessibility.** Verify classes, variants and inline geometry
  produce the intended CSS, including `cn`/tailwind-merge ordering, cascade,
  state variants and caller overrides (an `<a>` link styled as a button needs
  `cn(buttonVariants())`, never `<Button>` inside `<a>` or `role="button"` on a
  link; `Alert` sets each variant's icon colour in
  `apps/editor/src/components/ui/alert/alert-variants.ts`; `Button`'s
  `focusableWhenDisabled` sets `data-disabled` and `aria-disabled="true"`, not
  `:disabled`, so `disabled:` variants do not apply; `bits-ui` positioning props
  must go through `stripStyleProp` + `{@attach cssomStyle(...)}` in
  `apps/editor/src/components/ui/csp-style.ts` so strict CSP `style-src 'self'`
  sees zero inline `style="..."` attributes, and `Checkbox` omits `name` for the
  same reason). A visual no-op, or a
  rule that carries behaviour (hiding, showing, raising), needs computed-style
  or visual evidence (delivery screenshots for routine visual layout, or a
  single reachability/computed-style check in the owning spec): a selector that
  never matches passes every test that does not look. Hold UI to WCAG 2.2 AA:
  accessible names that contain their visible text (the language switcher's
  "Language English" keeps whitespace between spans), native structure and landmarks, live regions (above), `aria-busy`, focus order and
  visible focus, focus management in `AppShell` (focus moves to `<main>` after
  in-app navigation, and when the focused control inside `<main>` is removed;
  the skip link focuses `<main>` because hash history owns the fragment), menu
  and dialog keyboard behavior, contrast in light and dark, and
  `prefers-reduced-motion`. Components under `apps/editor/src/components/ui/` wrap
  `bits-ui` with DHCW semantic tokens (ADR-010, ADR-022; no Radix or Base UI);
  hand-rolled competing overlay primitives are a finding.
- **Responsive layout.** Check a changed screen at 375 px and 200% zoom, and a
  changed row of controls in Welsh at each changed layout's narrowest width
  (`apps/editor/tests/e2e/AGENTS.md`, _What earns an E2E test_; screenshots carry
  routine visual layout checks). A stuck or pinned bar is `position: fixed`, so
  a page `scrollWidth` check misses its overflow: its evidence is each control it
  keeps in view (a pinned foot's bar, not its notices) in the viewport.
