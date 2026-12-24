# STY-276: Guide Admins to a retired entry when its name is already taken

- **Status**: Done — split from `STY-247` S2 and D12 (owner, 2026-12-24)
- **Type**: Feature + Copy
- **Area**: Domain + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-247](STY-247-editor-api-category-and-organisation-retire-and-reinstate.md) (hard — the `Retired` view and `Reinstate` the guidance points to; brings `STY-245`, `STY-246`, `STY-275` and `STY-271` with it)
- **Binding ADRs**: ADR-008, ADR-010, ADR-014, ADR-015 §Model the domain, not the spreadsheet, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Delivered**: _(PR link in merge history)_

## Summary

When a Tenant Admin gives a category or organisation a name or abbreviation that a retired entry still holds, the form says so and points them to the `Retired` view to reinstate it, rather than only saying the name is taken. The list-limit message also says that retired entries count towards the limit, and an entry another Admin retires while its form is open is announced as retired. Until this ships, the forms show accurate but less helpful messages.

## Scope

One shared active-vs-retired duplicate classifier (`domain/`) behind both the local pre-check and the `409` refusals of the category and organisation forms, separate Add and Change wording, the limit alert and `PATCH` `404` notice, bilingual copy reviewed with `copywriter-slim` (`i18n/`), and unit, jsdom and full-stack Playwright tests. No new API call: the unified `?includeRetired=true` lists (`STY-271`) already hold what the classifier needs. Nothing changes in what is written to the shared data source.

## Acceptance criteria

### S2: Adding a name a retired entry holds guides the Admin to reinstate it (STY-247 S2's last clause)

**Given** a Tenant Admin in API mode whose tenant has retired categories or organisations
**When** they save the Add form for a category or organisation
**Then** the outcome is announced as `STY-245` S1 and `STY-246` S1 describe
**And** if an Admin tries to add a category or organisation whose name or abbreviation matches a retired entry, the error message guides them to reinstate the retired entry rather than only saying it is taken

### S4: Role gating, Welsh copy, accessibility and full-stack E2E hold (STY-247 S4, for this guidance)

**Given** API `Product Lead`s, `Viewer`s, Sheets mode, desktop/phone viewports and English/Welsh locales
**When** component, accessibility and full-stack Playwright tests run
**Then**:

- The guidance appears only inside the Admin Add and Change panels, so `Product Lead`s, `Viewer`s and Google Sheets mode never see it
- Every new English and Welsh string follows the `copywriter` skill with zero axe violations
- `STY-247`'s full-stack Playwright spec in `cwm-aur` also tries to add the retired category's name and sees the guidance before reinstating it

### S5: Change, the list limit and a concurrent retirement say what happened (STY-247 D12)

**Given** a Tenant Admin with an Add or Change panel open on a category or organisation
**When** a save meets a retired match, the list limit, or an entry another Admin has just retired
**Then**:

- On Change, a retired match says a retired entry already uses the name and to choose another, without offering to reinstate it
- A retired match already in the cached list is refused locally with no `POST` or `PATCH`; one found only by a `409` is classified from the list re-read after the refusal, falling back to the neutral copy if that read failed or no match is found
- The `200`-entry limit alert notes that retired entries count towards the limit
- A `PATCH` `404` for an entry the re-read list shows as retired says it was retired and can be reinstated, rather than that it is no longer listed

## Tests

Follow `apps/editor/AGENTS.md` seams:

- **Pure helper tests**: the shared active-vs-retired duplicate classifier (covering English names and EN/CY displayed abbreviations on both local pre-checks and `409` responses across Add and Change) and concurrent-retire `404` classification.
- **Component & page jsdom tests**: `families-page.test.tsx` covering both cached local-pre-check retired duplicates (zero HTTP write) and stale-cache concurrent `409` Add (_reinstate_) vs Change (_choose another_) retired-match and neutral fallback copy (preserving `STY-246` D8 blank-Welsh `cy` focus routing), `200`-entry limit alert noting retired entries count, and concurrent-retire `PATCH` `404` notice.
- **Playwright E2E**: extend `STY-247`'s `cwm-aur` full-stack spec per S4.

## Decisions

- **D1** (owner, 2026-12-24, refine-sizing 3a): move `STY-247` S2's last clause verbatim into this story, so retire and reinstate are reviewed without the duplicate-name wording that touches both lists' forms. Scenarios keep their `STY-247` numbers; S5 states `STY-247` D12 (2) as a scenario.
- **D2** (owner, 2026-12-24, refine-sizing 3a): `STY-247` D4's `409` guidance and D12 (2) are built here. They replace the neutral "already in use" copy that `STY-245` D11 and `STY-246` D14 ship.

## Starting point

Audited at `377c35901` (moved from `STY-247`):

- `onSettled` awaits `readBackAfterWrite` before per-call `mutate(..., { onSuccess })` runs. That same ordering means `queryClient.getQueryData` inside per-call `onSuccess` already holds the fresh `?includeRetired=true` list for concurrent `409` retired-match classification and `PATCH` `404` concurrent-retirement detection without a second refetch — while cached retired duplicates are caught first by the same active-vs-retired classifier inside the local pre-check (sending no `POST`/`PATCH`).

## Out of scope

- Retire and Reinstate actions, the `Active | Retired` filter and the glossary update ([STY-247](STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
- Welsh full-name uniqueness ([CHO-141](../../chores/CHO-141-enforce-welsh-displayed-name-uniqueness-across-tenant-lists.md)).

## Delivery

**What the editor writes** (`README.md`, _What the editor writes_): nothing changes, in API
mode or in Google Sheets mode. The editor makes no new API call and sends none differently:
only what it says about a refusal changes. The API, its migrations and the public site are
untouched.

### Departures

- **The guidance is the field's own error, with no button to the `Retired` view**, which
  `STY-247`'s _Contract for dependents_ allowed for. An error is its input's description,
  which can't hold a control; going to the view closes the form, and what was typed with it;
  and an organisation can be refused for its name and its abbreviation at once, by two
  different retired ones. The error names the view as the `Retired` notice does.
- **An abbreviation is only said to be a retired one's when no active organisation shows it
  either**, in the languages its input answers for, since reinstating wouldn't free it.
- **A read-back that failed counts as not read, though an older list is cached.** The record
  names `getQueryData`, which would give that older list; `useListSinceWrite` reads the
  query's state too.
- **An entry the `404` was for that is listed as active again**, retired and reinstated
  between the two reads, is still announced as no longer listed.
- **The page's cases are in a suite of their own**, `families-page-retired-match.test.tsx`,
  run for both lists, not in `families-page.test.tsx`. That a failed read-back can't say who
  has the name is held by `use-list-since-write.test.ts`. The neutral refusals stay in the
  suites of `STY-245`, `STY-246` and `STY-275`.

### Contract for dependents

Paths are from `apps/editor/src/`.

- **`takenProblem`** (`domain/roadmap/list-entry-name.ts`) says whether what holds a name or
  an abbreviation is active (`taken`) or only retired (`taken-by-retired`).
  `englishNameTaken` and `checkOrganisationInput` go through it, and each form's
  `refuseTaken` runs the same check over the list read again after a refusal.
- **`useListSinceWrite`** (`features/roadmaps/shared-lists/`) gives the list as a write's own
  read-back left it, or `null` when it wasn't read. It makes no read of its own.

### Scenario evidence

Paths are from `apps/editor/`.

| Scenario | Held by                                                                                                                                                                                                                                                                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S2 ✅    | `src/domain/roadmap/list-entry-name.test.ts` and `organisation-changes.test.ts`; `src/features/roadmaps/pages/families-page-retired-match.test.tsx` and `families-page-organisations.test.tsx`                                                                                                |
| S4 ✅    | `tests/e2e/api/accessibility.spec.ts`; `tests/e2e/full-stack/retiring-list-entries.spec.ts`; the read-only and Google Sheets cases of `families-page-retirement.test.tsx`, `families-page-categories.test.tsx` and `families-page-organisations.test.tsx`; before/after screenshots in the PR |
| S5 ✅    | `families-page-retired-match.test.tsx`; `src/features/roadmaps/shared-lists/use-list-since-write.test.ts` and `change-impact.test.ts`; the limit cases of `families-page-categories.test.tsx` and `families-page-organisations.test.tsx`                                                      |
