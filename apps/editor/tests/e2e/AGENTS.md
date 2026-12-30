# apps/editor/tests/e2e — Playwright

End-to-end tests of the production build, with Google faked (ADR-006).

## Fakes and fixtures

- Import `test`, `expect`, `connect` and `roadmapCards` from
  `apps/editor/tests/e2e/fixtures/test.ts`, so every test gets the fakes and the
  hermetic guard.
- `gis` (`apps/editor/tests/e2e/fixtures/fake-gis.ts`) fakes Google Identity Services and
  `sheets` (`apps/editor/tests/e2e/fixtures/fake-sheets.ts`) the Sheets API over the
  root `fixtures/sheets/`; their docblocks are the API (writes record in `sheets.writes`,
  never `reads`).
- Anything the real APIs would reject, any request to another origin, and any access
  token reaching storage, cookies, the URL or the console fail the test at teardown.
  Extend the fakes for a new external dependency; never loosen the guard.
- Drive the header's account menu through `chooseFromAccountMenu` / `disconnectFromHeader`
  (`apps/editor/tests/e2e/fixtures/account-menu.ts`) and the reconnect dialog through
  `reconnectDialog` / `reconnectButton` (`apps/editor/tests/e2e/fixtures/dialogs.ts`);
  the header has no Connect or Disconnect button.

## Timing, layout and selectors

- No sleeps. For back-off or expiry, install `page.clock` before `goto` and fast-forward;
  time still ticks in real time until moved, so stop seconds short of a deadline before
  moving the rest. Move to session warning/end with `sessionMs()` and `SESSION_WARNING_MS`
  (`apps/editor/tests/e2e/fixtures/fake-gis.ts`), never a hardcoded sum; a grant shorter
  than ~180 s opens the modal warning immediately and hides the page from role queries.
- `sheets.reads`, `sheets.tokens` and `gis.tokenRequests` fill as requests arrive: await
  a state only those requests produce, or `expect.poll`, before asserting on one (cached
  cards already on screen prove nothing).
- Navigate with relative URLs (`./`, `./#/roadmaps/producta`) so a base path only
  changes `baseURL`. Trigger the `beforeunload` leave warning with
  `page.close({ runBeforeUnload: true })` and handle it in `page.on("dialog")`.
- Specs assert English copy from `apps/editor/src/i18n/locales/en.ts`. Before changing a
  control's text or accessible name, grep `apps/editor/tests/e2e/` for the old text and
  run every spec that reaches it (or the whole suite for shell controls).
- At 1280 px the navigation rail shares link names with cards: scope page queries to
  `main`, and pass `exact: true` for `"Manage"` since Playwright matches role names by
  substring.
- Measure border boxes and read compared boxes in one `boxesOf` call
  (`apps/editor/tests/e2e/fixtures/layout.ts`); add a `reducedMotion: "reduce"` run
  only where an animation moves or hides the measured control.
- Wait for popup focus/close transitions to settle before acting next: `openDialog`
  returns once focus is inside, `openMenu` and `openAccountMenu` once the opening
  animation has ended too, so choose a menu item by pointer only after one of those two;
  closing/confirming helpers (`confirmPublish`, `escapeFrom`) return once the popup is
  gone. Press Escape inside a focused popup with `escapeFrom`.
- Redden a race deterministically by holding what a step waits for (`page.route`,
  `page.clock.pauseAt`, or a paused closing animation like `holdPublishDialogClosing`),
  releasing it, and asserting once when the helper returns — never with a hope-it-collides
  delay.

## API mode's suites

- `apps/editor/tests/e2e/api/` drives the API-mode build against `FakeApi`
  (`apps/editor/tests/e2e/api/fixtures/fake-api.ts`), which fakes the API and its sign-in
  provider in the browser. Import its specs' `test` from
  `apps/editor/tests/e2e/api/fixtures/test.ts`.
- Keep `FakeApi` a thin stub of the session, sign-in and reads (a `POST` that changes
  nothing included), for browser, clock, sign-in refusal and read-only states the real
  API cannot reach on cue: its answers pass the generated schemas, and any route it does
  not serve fails the test. Leave the API's writes, validation, authorisation,
  idempotency and merge to the real API in `full-stack/`, never re-implemented here.
- `apps/editor/tests/e2e/full-stack/` runs the API-mode build against the real API, with
  nothing faked, over a `roadmaps_e2e` database seeded afresh each run. An API write's
  round trip runs here; inject a fault the API cannot produce on cue around a real request
  (`page.route` with `route.fetch()`, then `route.abort()`). Read specs assert the seed's
  counts, so a write spec writes in a tenant they do not read, under a name new to each
  attempt, so parallel specs and CI's retries never meet it.
- Headless Chromium fires no focus or visibility event when tabs change: dispatch the
  window's `focus` to check a tab coming back.

## What earns an E2E test

- Hold a journey's behaviour in a Vitest page test, and give it a spec here only for
  what jsdom cannot see (layout, reflow, computed styles, focus and its indicator,
  Base UI's timing, the built bundle's routes, `beforeunload`, the clock, the popup
  gesture, and the axe scans and aria snapshots of _Look checks_) and for one round
  trip per kind of write (through the Google fakes in Sheets mode, against the real API
  in `full-stack/`), asserting no more than its page test cannot.
- Run a journey once and vary one axis at a time, avoiding multi-axis cross-products:
  test Welsh alone for overflow and wrapping; repeat in dark theme only where `dark:`
  styles or colour contrast can differ; test each changed layout once at its narrowest
  width rather than a pair either side of every breakpoint; assert in a repeat only
  what can differ; and extend the owning spec instead of adding a parallel chrome or
  dialog spec.
- Check a position or a size only for an accessibility rule (such as reflow at 375 px)
  or visibility and reachability, never cosmetic pixel equality or sub-pixel alignment.

## Look checks

The DHCW look is held without screenshots: aria snapshots, computed styles and focus
tours.

- Each key screen has an exact aria snapshot (`children: "deep-equal"`) in
  `apps/editor/tests/e2e/structure.spec.ts-snapshots/`. After a deliberate change, run
  `pnpm editor:test:e2e structure.spec.ts --update-snapshots` (or `=all` to write a new
  snapshot, restoring unrelated rewritten files with `git checkout -- <file>`) and review
  the YAML diff. Playwright's update replaces fixed literals with loose patterns (caught
  by `apps/editor/build/aria-snapshot-literals.test.ts`) and drops text that is a
  control's only child (`button "Publish changes": Publish` → `button "Publish changes"`),
  which breaks the next run — restore literals and control text before committing.
- CI serves under `/roadmaps/`: after changing structure snapshots, run them once with
  `GITHUB_REPOSITORY=DHCW-Digital-Health-and-Care-Wales/roadmaps`.
- Snapshot `main`, header, menu, dialog, form or notice, never the footer (whose version
  changes per build).
- Compare computed styles with `tokenColour(page, "--token")`
  (`apps/editor/tests/e2e/fixtures/look.ts`), never a copied colour.
- Every tab stop in `apps/editor/tests/e2e/focus-indicator.spec.ts` must match
  `focus-fill`, `focus-ring` or `focus-link` and carry a unique label; run full page
  and dialog tours in one theme unless a control introduces a `dark:` focus override,
  keeping both themes on the representative control-kind check, and open any new
  on-request form field in the item dialog tour there too.
