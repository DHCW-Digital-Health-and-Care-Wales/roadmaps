# ADR-008: Internationalisation — English and Welsh

- Status: Accepted
- Date: 2026-11-10 (last amended 2026-12-24, STY-274)

## Context

The UI must be available in English (`en`, default) and Welsh (`cy`). Other languages are
out of scope for now but adding one must be a data change, not a code change. Welsh has
six CLDR plural categories (zero, one, two, few, many, other), so string concatenation
and English-only pluralisation are not acceptable.

## Decision

- **Library**: `i18next` + `react-i18next`. This is a mature, widely known stack.
  Pluralisation goes through `Intl.PluralRules`, which handles `cy` correctly, and message
  keys get compile-time types. No HTTP backend: both catalogues are small and bundled.
  No `i18next-browser-languagedetector`; a few lines of our own detection is enough.
- **Location**: `apps/editor/src/i18n/`
  - `languages.ts`: `supportedLanguages = ['en', 'cy'] as const`, the `Language` type,
    `defaultLanguage = 'en'`, and endonyms (`English`, `Cymraeg`).
  - `locales/en.ts` is the source of truth (a nested `as const` object, keys grouped by
    feature: `common`, `layout`, `auth`, `roadmaps`, `errors`, `notFound`, `theme`,
    `language`, plus `landing`). `locales/cy.ts` is typed against the English shape
    (`Catalogue<typeof en, …>` from `catalogue.ts`, applied with `satisfies`), so a missing
    or extra key fails `pnpm typecheck`. Plural keys use each language's own CLDR
    categories: English `_one`/`_other` (plus an optional `_zero`, which i18next uses for
    0 in any language) become all six Welsh forms, and a missing Welsh form is a type
    error.
  - `create-i18n.ts`: a factory (`createI18n({ language })`) used by the composition root
    and by tests, which get a fresh isolated instance. No global side-effect import and
    no `initReactI18next`: the instance reaches React only through `I18nextProvider`.
    It also exports `syncDocumentLanguage(i18n)` for the document sync below.
  - `language-preference.ts`: resolves the language from the stored preference, then
    `navigator.languages` (any `cy-*` → `cy`), then `en`. It persists explicit choices in
    `localStorage` (non-sensitive; reads and writes wrapped in try/catch).
  - `i18next.d.ts`: `CustomTypeOptions` declaration for typed `t()` keys.
- **Document sync** (STY-004): on language change, set `<html lang>` and `document.title`
  (`syncDocumentLanguage`, called once by the composition root).
- **UI**: a `LanguageSwitcher` in the header. It is an accessible Base UI/shadcn menu or
  select, shows each language's endonym with a `lang` attribute, and has a localised
  accessible label. It lives in `components/layout/language-switcher.tsx` (an app-shell
  piece, not a feature), built on the shadcn `dropdown-menu` with a radio group. Its
  accessible name is "Language English" (a visually hidden label plus the visible
  endonym), so it contains the visible text. STY-005 places it in the header.
- **Rule**: every user-facing string, including aria-labels, page notices, error copy and the
  page title, comes from the catalogues. The domain and infrastructure layers emit no
  copy. UI maps `AppError.kind` to an `errors.*` key; `en.ts` uses
  `satisfies Record<AppErrorKind, string>` (and likewise for auth statuses and codes), so a
  new kind without copy fails type checking. `eslint-plugin-i18next`'s
  `no-literal-string` (mode `jsx-only`) rejects literal JSX text and literal `aria-label`,
  `title`, `alt`, `placeholder` and `label` attributes in `apps/editor/src/**/*.tsx`, except tests and
  `components/ui`. Endonyms in `languages.ts` are deliberately untranslated.
- **Formatting**: any dates and numbers use `Intl` with the active language. None are
  needed yet.
- **Google UI**: the OAuth popup is rendered by Google in the user's Google account
  language. We do not control it.
- **Translation quality**: the initial Welsh strings are machine-assisted. They must be
  reviewed by a fluent Welsh speaker before a public launch, and `apps/editor/README.md` tracks this.

### STY-095 amendments

From the owner's STY-095 grilling (2026-11-23, STY-096 D2–D4, STY-098 D1–D2); the rest
of the decision stands.

- **The public site's interface text moves to typed catalogues**, from STY-096
  (react-i18next for the site was reversed there; see _STY-096 amendments_): it and the
  fixed text the site owns become typed catalogues with the six Welsh plural forms,
  while roadmap content stays data in both languages. The site's own location, its
  language toggle and its browser-language rule (Welsh when any browser language is
  Welsh) stay its own (STY-096 D7, STY-099).
- **English shown in place of Welsh is marked** (WCAG 2.2 SC 3.1.2) in both apps:
  roadmap content resolves to its text and the language it is in, and renders through
  one component that sets `lang` when that differs from the page's; content set inside
  a sentence is placed as an element by the catalogue (`<Trans>` in the editor), so
  only it is marked; an attribute takes the
  English unmarked, since it cannot mark part of its value. The site's half is
  STY-096, the editor's STY-098.

### STY-096 amendments

From the owner's decision in STY-096 delivery (2026-11-23, STY-096 D10); the editor's
library and the rest of the decision stand.

- **The public site has no runtime i18n library.** i18next and react-i18next add about
  23 KB gzip to the site's script, past its 100 KB script budget (ADR-016), so the site
  keeps the editor's catalogue layout under `apps/public-site/src/i18n/` without them.
  `locales/en.ts` is the source of truth, and `locales/cy.ts` is typed against it with
  `satisfies Catalogue<typeof en, "cy">`, so a missing or extra key fails `pnpm typecheck`.
  Components read the page's catalogue by property (`useStrings()`), never by string
  key; a value filled in is a typed function, and a sentence around an element, such as
  roadmap content, is a function given that element (`sentence()`).
- **Counts** take each language's forms through `plural()` (`plural.ts`), which chooses
  one with `Intl.PluralRules` and requires every form the language uses. A count
  carries its language, so a missing Welsh form, or a Welsh count in English forms, is
  a type error; a test holds each language's forms to `Intl.PluralRules`.
- The site's tests read the catalogues directly, and `eslint-plugin-i18next`'s
  `no-literal-string` covers `apps/public-site/src/**/*.tsx` as it does the editor.

### DEF-041 and DEF-042 amendments

From the owner's defect triage (2026-12-08, `DEF-041` D1 and `DEF-042` D1); the rest of the
decision and the `STY-095` marking rule stand, with two accepted exceptions in the editor:

- **Transient status messages and the shut Tags hint** (`editing/quick-add.tsx`,
  `editing/tags-field.tsx`, `editing/details-messages.ts`): stay plain text with quoted
  English unmarked, like attributes, rather than converting live-region message builders to
  `<Trans>` elements for patchy assistive-technology support.
- **Form controls holding English roadmap content** (`editing/edit-form.tsx`,
  `editing/details-field.tsx`, `editing/tags-field.tsx`, `editing/quick-add.tsx`,
  `dialogs/add-roadmap-form.tsx`, `families/family-form.tsx`): carry no control-level
  `lang="en"`, avoiding overriding Welsh `aria-label` names and inconsistent screen-reader
  behaviour on editable inputs.

### STY-272 amendments

From `DEF-065` D2–D3, built in `STY-272`; the rest stands, with one more accepted exception
to the `STY-095` marking rule, in both apps:

- **An option's label carries one `lang`, its name's**: the public site's `<option>` for an
  organisation (`org-filter-disclosure.tsx`) and the editor's checkbox label
  (`dialogs/item-form.tsx`) read "name (abbreviation)". An `<option>` can't mark a part of
  itself, and the form holds a choice's label as one string. Either takes the language its
  name (or, in the editor, its short name) is shown in, even when its abbreviation falls
  back to English. Everywhere else each part is marked on its own.
- **Welsh abbreviations are held only where the body uses one on its own Welsh-language
  site**, and take the fluent Welsh speaker's review before launch, as all Welsh here does.

### STY-274 amendments

From the owner's `shared-lists-ux-analysis` decisions (2026-12-21), built first for families in
`STY-274`; the rest stands:

- **A reference-list entry's names are a pair, English with optional Welsh, edited together in
  API mode**: families, and categories since `STY-245`, with organisations to follow. They are short
  official names, so they don't wait for the later pass that lets people write roadmap prose
  (titles, visions, outcomes) in Welsh. Google Sheets mode keeps the
  Welsh ones read-only (ADR-013).
- **Each input of the pair is labelled with its language, tagged `EN` or `CY`, and carries no
  `lang`**, as `DEF-042` D1 settles for form controls. Everywhere else the name is content,
  marked as the `STY-095` rule sets.

## Consequences

- Each new string needs `en` and `cy` entries. The type system makes forgetting one a
  build failure.
- Tests render through a test i18n instance (English by default). At least one component
  test and one E2E test exercise Welsh.
