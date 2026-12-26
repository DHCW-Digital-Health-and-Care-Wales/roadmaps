# EPC-031 delivery notes

- **Public-site changes readers can see need owner approval.** Put before/after
  screenshots in the PR for changes to text, marks, fonts, icons or styling.
  Wait for the owner to see and approve them before merging, even in a run
  authorised to merge (owner, 2026-11-23, STY-095 grilling).
- **The public script has about 2 KB to spare.** Lighthouse measured 98,075
  of the 100,000 bytes allowed by `apps/public-site/lighthouserc.json`,
  including Simple Analytics' 6 KB. Its `latest.js` can grow independently.
  Run `pnpm site:lighthouse` before choosing a version when adding or updating
  a package in the site's script, including React, React DOM or Lucide React.
- **Public modules:** follow the [site styling rules](../../../apps/public-site/README.md#styling).
- **Editor reset independence:** if an editor surface moves, check it without
  Preflight. In a disposable build of `apps/editor/src/styles/globals.css`,
  replace `@import "tailwindcss";` with `@layer theme, base, components, utilities;`
  then import `tailwindcss/theme.css` into `layer(theme)` and
  `tailwindcss/utilities.css` into `layer(utilities)`. Compare only migrated
  surfaces; restore the import afterwards.
- **Design system comparison, 1.8.0 to 1.9.0** (ADR-022 rule 1; PR #862): start the next
  review from 1.9.0. `src/tokens`, `src/foundations` and `src/utilities` are the same in
  both, so no generated value moved. Four stylesheets in `src/components` changed:
  - `site/_header.scss`, in the secondary navigation only: links take the link-hover colour
    instead of an underline on hover, and a yellow fill with a 4px inset bar on focus; the
    menu list's background is transparent.
  - `forms/_filter.scss`: small checkbox and radio labels in the filter panel use the body
    font size.
  - `actions/_back-link.scss` and `navigation/_breadcrumb.scss`: a new `--flush` variant,
    with no top margin and a 24px bottom margin.

  Neither app loads these styles, and each keeps its own header, filters and back link, so
  nothing rendered changes and there is nothing to adopt.
