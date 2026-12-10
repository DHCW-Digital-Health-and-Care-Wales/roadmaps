# CHO-100: Assembled UX prototype pages stay compact without repeating logos, icons or indentation

- **Status**: Proposed — assembled frames pages repeat logos, inline SVG icons and Prettier indentation across every artboard
- **Type**: Chore + Docs
- **Area**: Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — single-pass jsdom deduplication and compact HTML output in `ux-prototypes` scripts, with S1–S4 edge cases specified
- **Delivered**: _(PR link in merge history)_

## Summary

Static frames prototype pages range from 0.31 MB to 2.26 MB (the latest four, PR #565 included, all over 1 MB), taking prototype HTML to 8.47 MB across 15 committed pages (10.73 MB with PR #565). Most of that size is overhead: brand logos repeated in every header, hundreds of identical inline icons, and Prettier indentation across deeply nested markup. Done looks like: the frames assembler automatically deduplicates repeated inline SVGs and `data:image/*` images and emits Prettier-safe compact markup in one self-contained HTML file (~75–80% smaller), the page check catches broken sprite or image references, and the skill guides record the behaviour concisely.

## Measurement

At commit `d8c01e04` (committed `docs/analysis/*/*.html` pages) and open PR #565 commit `3da4f467` (`members-and-assignments-ux-prototypes.html`, 9 designs / 32 desktop+phone artboards / 64 frames). All sizes use decimal KB/MB (`1 MB = 1,000,000 B`):

| Area                                                                               | Measurement                                                                                                                                                                     | Verdict                                                                       |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Existing 15 committed `docs/analysis/*/*.html` pages                               | 8,468,413 B (8.47 MB); recent logo-bearing pages are 1.19 MB (`invitation-acceptance`, 827 KB inline `currentColor` logo SVGs) and 1.63 MB (`api-sign-in`, 856 KB)              | Grows with every frames prototype; adding PR #565 reaches 10.73 MB            |
| `roadmap-compact-view-ux-prototypes.html` (existing hand-made sprite)              | 937,568 B (0.94 MB) despite 100 `<symbol>` and 861 `<use>` elements; Prettier indentation alone is 568,257 B (60.6%)                                                            | Proves manual sprites neither prevent bloat nor replace assembler compaction  |
| PR #565 total size (`members-and-assignments-ux-prototypes.html`)                  | 2,261,586 B (2.26 MB), 27,694 lines; LZMA compresses to 40,824 B (55.4×); gzip reaches 501,928 B (4.5×, since 71 KB artboard pairs exceed gzip's 32 KB window)                  | High structural redundancy; visible copy is only 84,829 B (3.8%)              |
| Repeated DHCW header logos in PR #565 (`nhsw-logo.svg`, `dhcw-icon-white.svg`)     | 64 base64 `data:image/svg+xml` `<img src>` URIs (`hdr-logo` 28,230 B × 32 + `hdr-knot` 3,794 B × 32) = 1,024,768 B (45.3% of file)                                              | Store each repeated `data:image/*` URI once (-44% alone)                      |
| Prettier leading indentation in PR #565                                            | 682,989 B (30.2% of file; 666,412 B in body markup outside `<script>`, 19-deep DOM); similarly 57–61% in `roadmap-page-shell-ux-chosen`, `add-items` and `roadmap-compact-view` | Guard `<main class="wrap">` with `<!-- prettier-ignore -->` and strip indent  |
| Repeated inline `<svg>` icons in PR #565                                           | 806 instances of 21 unique child-only shapes (2,812 B unique, ignoring inter-tag whitespace) = 316,490 B raw (138,438 B markup + 178,052 B indent, 7,086 lines)                 | Extract eligible repeated inline `<svg>` children into one `<defs><g>` sprite |
| Repeated desktop `<aside>` sidebars (32×) in PR #565                               | 269,241 B raw; drops to 73,667 B (2.3 KB each) after icon deduplication and indentation stripping alone                                                                         | Keep static HTML; remaining ~60 KB does not justify JS shell templating       |
| Simulated PR #565 size (S1 sprite + S2 JSON map + S3 line-preserving indent strip) | 541,980 B (0.54 MB, -76.0% from 2.26 MB; collapsing inter-tag newlines would save only ~12 KB more while hurting diffs)                                                         | Large, clean win while staying 100% self-contained and line-diffable          |

## Acceptance criteria

### S1: Eligible repeated inline `<svg>` graphics share one `<defs><g>` sprite

**Given** prototype fragments assembled with `.agents/skills/ux-prototypes/scripts/assemble.mjs` containing repeated inline `<svg>` elements (such as Lucide icons or `currentColor` inline brand logos)
**When** `assemble.mjs` builds the review page in a single `jsdom` pass alongside frame-code stamping
**Then** eligible inline `<svg>` graphics are grouped by their child markup alone, ignoring whitespace-only text between child elements (so identical icons at different indentation depths or with different outer class, size or ARIA attributes share one definition), and each group that appears at least twice and saves bytes when replaced is emitted once as `<g id="uxp-svg-<n>">` inside a single `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>…</defs></svg>` sprite at the start of `<main class="wrap">` (never `<symbol>`, which clips or offsets graphics whose `viewBox` does not start at `0 0`, and never `display:none`)
**And** generated IDs are numbered deterministically in order of first appearance and avoid colliding with any existing `id` on the page
**And** each replaced `<svg>` keeps all its outer attributes (`viewBox`, `class`, `role`, `aria-hidden`, `aria-label`, sizing and presentation attributes) and holds `<use href="#uxp-svg-<n>"></use>`
**And** eligibility uses a strict allowlist: descendants may only be `path`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `rect` or `g`, carrying no `id`, `class` or `style` attributes and no `url(#…)` references in attributes (leaving `<use>`, `<text>`, `<title>`, `<desc>`, `<style>`, `<script>` and `<foreignObject>` inline unchanged)
**And** any `<svg>` whose interior descendants match a selector from a page CSS rule declaring any property other than `box-sizing` (tested via `jsdom`'s `querySelectorAll`) is left inline unchanged, so harmless CSS box-model resets such as `mock.css`'s `.ab * { box-sizing: border-box }` do not block deduplication while rules declaring presentation, geometry or visibility properties keep affected `<svg>`s inline.

### S2: Repeated `data:image/*` `<img>` assets are stored once in an escaped JSON map

**Given** prototype fragments containing repeated `<img>` elements whose `src` starts with `data:image/` (such as base64 DHCW header logos), leaving `srcset` untouched
**When** `assemble.mjs` builds the review page
**Then** each distinct `data:image/*` `src` string appearing at least twice is stored once in a JSON map (with `<` escaped as `\u003c`) inside its own synchronous `<script>` placed immediately after `</main>` and before the review-chrome `<script>`
**And** each matching `<img>` replaces `src` with `data-uxp-src="<key>"` and is hydrated synchronously by that script before `load`, preserving `<img>` accessible names (`alt`), aspect ratio and SVG style isolation while keeping the page a single self-contained HTML file (relying on JavaScript as the review bar already does).

### S3: Assembled frames markup stays compact and Prettier-stable without touching `.prettierignore`

**Given** a frames page produced by `assemble.mjs`
**When** Prettier formats the file (as `SKILL.md` step 7 and `pnpm format:check` require)
**Then** `assemble.mjs` guards `<main class="wrap">` (which holds the hidden sprite and sections) with `<!-- prettier-ignore -->`, strips only leading and trailing indentation on lines in text nodes (`[ \t]*\n[ \t]*` → `\n`) while keeping line breaks, and joins `<figure>` blocks with `\n`
**And** whitespace is left untouched inside `<pre>`, `<textarea>`, `<script>`, `<style>`, and any element with inline `style` or a matching page CSS rule declaring `white-space` of `pre`, `pre-wrap` or `break-spaces` (using the same `jsdom` rule-matching helper as S1)
**And** running Prettier on fresh `assemble.mjs` output changes only `<head>` and `<script>` (leaving `<main class="wrap">` un-indented), a second Prettier run is a no-op, `.prettierignore` is unchanged, and hand-written working-component pages (`component-page.mjs`) remain fully Prettier-formatted.

### S4: `check-page.mjs` catches broken or external `<use>` references and unloaded images

**Given** an assembled prototype page checked by `.agents/skills/ux-prototypes/scripts/check-page.mjs`
**When** any `<use>` element's `href` or `xlink:href` is not a local `#id` that resolves to an existing element in the document (rejecting both dangling `#id`s and external URLs such as `sprite.svg#x`), or any `<img>` on the page (visible or hidden) fails to load (`!complete || naturalWidth === 0`)
**Then** `check-page.mjs` reports the failure naming the owning design (or `the page` when outside a `<figure id>`) and exits non-zero.

### S5: Skill guides stay concise and observed runs prove parity and size reduction

**Given** `.agents/skills/ux-prototypes/SKILL.md`, `references/frames.md`, and the compaction pass (usable both inside `assemble.mjs` and over an assembled page so Delivery can verify committed pages without uncommitted scratchpad fragments)
**When** the chore is delivered
**Then** `references/frames.md` (_Assemble_) adds at most one concise sentence noting that repeated icons and logos are stored once by the assembler, `SKILL.md` step 7 lists S4's new failure cases alongside the existing `check-page.mjs` checks, and mechanical details live in `assemble.mjs`'s header comment (following `writing-for-agents` and `docs/operations/authoring-agent-instructions.md`)
**And** Delivery records observed runs on committed pages — `api-sign-in-and-account-ux-prototypes.html` (`currentColor` inline logos), `roadmap-compact-view-ux-prototypes.html` (existing hand-made `<symbol>`/`<use>` sprite) and either `members-and-assignments-ux-prototypes.html` (when present under `docs/analysis/`) or an assembled multi-frame fixture with base64 `nhsw-logo.svg` and `dhcw-icon-white.svg` `<img>` tags — showing before/after sizes, identical `page-text.txt`, byte-identical (or pixel-verified) artboard PNGs, Prettier idempotency (`pnpm format:check`), a positive probe proving repeated icons inside `.ab` deduplicate into `uxp-svg-1` under `mock.css` (with `.ab * { box-sizing: border-box }`), and negative probes (dangling `#id` and external `<use>`, unhydrated/broken `<img>`, `<svg>` with `<text>`, and `<svg>` styled internally by a page CSS presentation rule staying inline).

## Decisions

- **D1** (agent, 2026-12-10, after `$consult-opus` on Q1): Use `<defs><g id>` referenced by `<use>` (keeping `viewBox` on the outer `<svg>`) over `<symbol>`, because Chromium verification showed `<symbol>` clips or shifts graphics with an offset `viewBox` (such as DHCW's `20.21 18.5 …` logo) while `<defs><g>` renders byte-identically. Use a strict descendant allowlist and skip `<svg>`s whose interior matches any page CSS rule declaring a property other than `box-sizing`, rather than a denylist or rewriting `<style>`-bearing SVGs.
- **D2** (agent, 2026-12-10, after `$consult-opus` on Q2): Deduplicate repeated `data:image/*` `<img>` elements via a `\u003c`-escaped JSON map in its own synchronous `<script>` immediately after `</main>` over CSS `content:url()` (inconsistent browser behaviour, `naturalWidth === 0`), decoding to inline `<svg>` (loses SVG style isolation and misses raster images), or adding a brand-specific logo helper (`CHO-022`'s area). Accepts a brief alt-text flash before the post-`</main>` script runs on large pages; the review bar already requires JavaScript and S4 guards hydration across all `<img>` elements.
- **D3** (agent, 2026-12-10, after `$consult-opus` on Q3): Use `<!-- prettier-ignore -->` on `<main class="wrap">` with line-preserving indentation stripping over `.prettierignore` (no glob separates assembled frames pages from hand-written working-component pages, and `<head>`/`<script>` keep Prettier formatting) and over collapsing `<main>` onto one line (which ruins diffs for only ~12 KB extra savings).
- **D4** (agent, 2026-12-10, after `$consult-opus` on Q4): Check every `<img>` (visible and hidden) and reject external `<use>` URLs in `check-page.mjs`; keep `<aside>`/`<header>` shell chrome static without JS `<template>` cloning, and add no file-size cap check.

## Out of scope

- Re-assembling or editing existing committed prototype pages under `docs/analysis/` (each stays a self-contained snapshot, as in `CHO-022`).
- Adding a DHCW brand-logo helper or header styles to `assets/mock.css` (belongs with `CHO-022`'s shell work, if anywhere).
- JS `<template>` hydration for repeated shell chrome (`<aside>` / `<header>`): after icon deduplication and indentation stripping, 32 sidebars shrink from 269 KB to 73.7 KB, too small a gain for JS-constructed layout DOM.
- Dropping unused script exports in `check-page.mjs` (`CHO-096` also edits `check-page.mjs`; edits touch adjacent header lines, so whichever lands second rebases).
- Adding standing Vitest suites for the skill scripts (root `AGENTS.md` and `CHO-081`: verify by observed runs in Delivery).
