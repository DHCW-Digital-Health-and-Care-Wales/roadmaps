# CHO-117: Load editor English and Welsh i18next catalogues lazily per active language

- **Status**: Needs grilling — keeping `i18next` (D1); language-only versus route-namespace split and switch-failure handling need owner answers (Q1–Q2)
- **Type**: Chore + Refactor
- **Area**: i18n (en + cy) + Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-008
- **Suggested model**: Sonnet — contained `i18next` lazy loader, `LanguageSwitcher` error handling and `ADR-008` amendment once Q1–Q2 are answered
- **Delivered**: _(PR link in merge history)_

## Summary

The editor currently bundles both English and Welsh translation catalogues
synchronously into the initial script, shipping roughly 90 KB of Welsh
catalogue source (~18 KB gzipped) on every English visit and vice versa. Keeping `i18next` and
`react-i18next` with compile-time catalogue parity (D1), this chore loads only
the active language on startup and fetches the other language on demand when a
staff member switches languages. Replacing `i18next` with code-generated message
packages is out of scope. Splitting by route namespace and handling offline
language-switch failures need owner answers and an `ADR-008` amendment.

## Measurement

At commit `24b713db`:

| Area                                                            | Measurement                                                                                                                                           | Verdict                                                                        |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `apps/editor/src/i18n/locales/en.ts`                            | 2,040 lines, 96,872 B raw (24,043 B `gzip -9`); `roadmaps` (`:777-1989`, 1,213 lines) and `members` (`:465-776`, 312 lines) are ~75% of the catalogue | Load only when English is active (and split by namespace only if Q1 picks (b)) |
| `apps/editor/src/i18n/locales/cy.ts`                            | 1,860 lines, 89,992 B raw (17,753 B `gzip -9`); typed with `satisfies Catalogue<typeof en, …>`                                                        | Load on demand when Welsh is active or selected; keep compile-time type parity |
| `apps/editor/src/i18n/create-i18n.ts`                           | 50 lines; statically imports both `en` and `cy` (`:4-5`) and initialises synchronously (`initAsync: false`, `:27`)                                    | Replace eager dual-locale import in app boot with dynamic `import()`           |
| `apps/editor/src/app/composition.ts:206` & test helpers         | 1 production caller (`composition.ts:206`); 11 test and helper files (`render-with-providers.tsx`, `render-with-i18n.tsx` and 9 unit/component tests) | Keep synchronous test factory so unit/component tests stay fast and isolated   |
| `apps/editor/src/components/layout/language-switcher.tsx:28-31` | Calls `storeLanguagePreference(language)` then `void i18n.changeLanguage(language)` with no async loading state or failure handling                   | Load target bundle before switching; handle rejected imports per Q2            |

Re-measure at promotion with:

```sh
wc -l -c apps/editor/src/i18n/locales/en.ts apps/editor/src/i18n/locales/cy.ts
gzip -9 -c apps/editor/src/i18n/locales/en.ts | wc -c
gzip -9 -c apps/editor/src/i18n/locales/cy.ts | wc -c
rg -n 'createI18n|locales/(en|cy)|changeLanguage' apps/editor/src
```

## Acceptance criteria

### S1: Startup loads only the resolved active language's catalogue

**Given** a production build of `apps/editor`
**When** a visitor loads the editor with English resolved by `resolveLanguage()`
**Then** only the English catalogue chunk is fetched and rendered with no flash of raw translation keys
**And** when Welsh is resolved, only the Welsh catalogue chunk is fetched, with `<html lang>` and `document.title` staying synced per `ADR-008`.

### S2: Switching language fetches the target catalogue on demand and handles failure safely

**Given** a loaded editor running in English
**When** the user selects `Cymraeg` in `LanguageSwitcher`
**Then** the Welsh catalogue chunk loads on demand, the UI updates to Welsh, the preference persists, and focus and open state stay intact
**And** if loading the target chunk rejects (offline or mid-deploy), the editor applies Q2's settled fallback without showing raw translation keys or persisting a preference that failed to load.

### S3: Compile-time parity, synchronous tests and ADR-008 stay intact

**Given** the lazy `i18next` loader
**When** `pnpm editor:typecheck`, `pnpm editor:lint`, `pnpm editor:test`, `pnpm editor:build`, `pnpm editor:test:e2e`, `pnpm editor:test:e2e:api` and `pnpm knip` run
**Then** missing keys, extra keys or missing Welsh CLDR plural forms in `locales/cy.ts` still fail `pnpm editor:typecheck` via `Catalogue<typeof en>`, existing unit/component tests keep synchronous isolated `i18n` instances without network fetches, and `ADR-008` records the amendment replacing eager dual-catalogue bundling.

## Open questions

- **Q1 (Language-only vs route-namespace split)**: Should lazy loading split only by language (`en` vs `cy`), or also split `gate` and `workspace` namespaces so `/sign-in` skips the ~75% of strings under `roadmaps` and `members`?
  _Example:_ Today an English-speaking Product Lead opening `/sign-in` downloads both full English and Welsh catalogues (~42 KB gzipped source combined); language-only splitting drops Welsh (~18 KB gzipped source), while namespace splitting also defers `roadmaps` and `members` until entering the workspace.
  - (a) Split by language only first (`en` and `cy` dynamic imports) (recommended) — keeps one `en.ts` and one `cy.ts` catalogue, preserves existing `t("…")` keys and `Catalogue<typeof en>` unchanged, and removes the unused language with minimal plumbing.
  - (b) Split by language and by `gate` / `workspace` namespace — shrinks `/sign-in` further, at the cost of splitting catalogue files, declaring multiple namespaces in `i18next.d.ts`, and coordinating namespace loading on route entry.

- **Q2 (Failure when switching language offline or mid-deploy)**: What should a user see if fetching the other language's chunk fails when they click `LanguageSwitcher`?
  _Example:_ A staff member loses connectivity or keeps a tab open across a deploy, clicks `Cymraeg`, and the dynamic import rejects.
  - (a) Keep the current language active, leave the stored preference unchanged, and announce a translated error notice in the current language (recommended) — avoids raw keys or a broken preference on reload, adding one short error string in English and Welsh (reviewed with `copywriter`).
  - (b) Keep the current language active silently with no notice — adds no new copy, at the cost of giving no feedback when a switch fails.

## Decisions

- **D1** (owner, 2026-12-18, React vs SvelteKit comparison review): keep `i18next` and `react-i18next` with lazy catalogue loading (Option A) rather than adopting Paraglide or a generated `@roadmaps/i18n` workspace package.

## Out of scope

- Replacing `i18next` / `react-i18next` with Paraglide or build-time message code generation (rejected in D1).
- `apps/public-site/`, which already statically prerenders separate `/en/` and `/cy/` pages without `i18next` (`ADR-008` _STY-096 amendments_).
