# ADR-010: Align the UI with the DHCW design system by porting its tokens

- Status: Accepted (owner, 2026-11-10, analysis decisions 1–7); supersedes ADR-005's
  _Visual direction_. [ADR-022](ADR-022-share-dhcw-design-tokens.md) supersedes the
  manual source, tier locations, upgrade rule and dark-mode premise only. The
  editor's theme safeguards, visual rules and amendments stand.
- Date: 2026-11-10 (last amended 2026-12-25, STY-277)

## Binding rules

_Synced through: STY-277 amendments; sections below are authoritative on conflict._

- **Tokens**: Port DHCW's values and patterns into our Tailwind v4 theme and shadcn/Base
  UI components; never load its CSS, Sass or macros. Where the values come from, where
  each tier lives and how the pin is upgraded are ADR-022's. Colour literals appear only
  in primitives; components use semantic tokens, never a primitive (_Decision_, tested).
- **Locked theme**: Only semantic tokens generate utilities. Lint rejects unknown classes,
  arbitrary colour, type, radius, shadow or font values, opacity modifiers on colours,
  `dark:` colour overrides, ad-hoc focus styles, design properties in inline `style`,
  literal colours in SVG attributes, and class lists it cannot read. `cn` knows the
  theme's own text and shadow names, so it never drops a type size (_Decision_, tested).
- **Colours that are data**: Only the roadmap swatch component paints a roadmap's or
  family's colour, or one offered for a family, through a documented lint exception,
  never behind text and kept in forced colours. The offered colours are literals outside
  the token tiers, and a tick or dot on one has 3:1 or more (_Decision_, _STY-277_).
- **Themes and contrast**: Dark mode stays. In both themes every text pair has 4.5:1, and
  every control boundary (`--input`) and focus pair 3:1; only decorative separators
  (`--border`) are exempt (_Decision_, tested).
- **Type and density**: DHCW's mobile type sizes at every width. Several fields a screen,
  no full-width buttons in the header, 40px buttons with a 32px small size, and no
  visited-link colour (_Decision_).
- **Focus and motion**: DHCW's yellow indicator everywhere, through the shared utilities:
  _fill_ for buttons, links and menu items, _ring_ for cards and inputs. Motion is
  minimal, and none under `prefers-reduced-motion` (_Decision_).
- **Branding**: Roboto, DHCW's logo, icon and names in both languages. No NHS branding
  beyond DHCW's own bilingual lockup, unchanged in the header (_Decision_).
- **Shell**: The navy left-hand navigation is the same in both themes. It lists every
  roadmap by family with its colour, then the families, categories and organisations, and
  marks the current page. Bars pinned to the screen start after its width, and card grids
  take their columns from the room they have (container queries). From `lg` it stands
  at full height, folds to a rail and is dragged to a remembered width; narrower, it is a
  drawer opened by a menu button in the top bar and in a live roadmap's sticky strip, not
  in a read-only snapshot's pinned header. The navy top bar and the phase banner scroll
  away, the banner can be dismissed until the next load, and the roadmap list is the home
  page (_STY-054_, _STY-065_, _STY-250_).

## Context

The editor is an internal DHCW tool, but it looks like a generic SaaS app: neutral
greys, an indigo accent, Geist, and a focus ring of about 1.5:1. DHCW's design system
(Sass, Nunjucks and a compiled stylesheet, no React) is built for public services. The
options are set out in
[the alignment analysis](../analysis/dhcw-design-system-alignment.md). This replaces the
_Visual direction_ bullet of [ADR-005](ADR-005-ui-stack-shadcn-base-ui-tailwind-v4.md)
("clean SaaS, neutral palette, a single restrained accent").

## Decision

- **Port, don't load.** DHCW's token values and component patterns are re-expressed in
  our Tailwind v4 theme and our shadcn/Base UI components.
  - We never import `nhsw.css`, its Sass or its Nunjucks macros.
  - The source is pinned at a release tag (v0.1.104 at the time of writing). A Vitest
    drift test compares our copied values with the pinned source; upgrading the pin is a
    deliberate change that updates the values and the test together.
- **Two token tiers in `apps/editor/src/styles/globals.css`:**
  - _Primitives:_ `--nhsw-*` holds values copied from DHCW, and `--app-dark-*` holds our
    own dark-theme values. Primitives are plain custom properties, not Tailwind theme
    colours, so no utility class exists for them.
  - _Semantic tokens:_ shadcn's names plus our own (`--link`, `--focus`, `--status-*`,
    …). Each is a `var()` reference to a primitive.
  - Colour literals appear only in primitives (tested).
- **The theme is locked.** Tailwind's default colours, font sizes, shadows, fonts and
  letter-spacing are removed, so only semantic tokens generate utilities.
  - Lint (`eslint-plugin-better-tailwindcss` plus `no-restricted-syntax` blocks in
    `apps/editor/eslint.config.ts`) rejects:
    - unknown classes;
    - arbitrary values, in brackets or parentheses, for colour, type, radius, shadow or
      font;
    - opacity modifiers on colour utilities (`bg-foreground/20`): a tint or overlay is a
      semantic token, so the contrast test sees it;
    - `dark:` colour overrides;
    - ad-hoc focus styles;
    - design properties in inline `style` (colour, font family, size and weight, line height,
      letter-spacing, radius, shadow), while layout properties stay allowed;
    - literal colours in SVG attributes;
    - primitives referenced outside `globals.css`;
    - a class list reaching `className` or `cn()` through a variable lint cannot read:
      one whose name ends neither `Classes` nor `_CLASSES` and is not one the plugin
      reads by default.
  - Class merging (`cn`) is configured with the custom text and shadow names, so it
    never drops a type size as if it were a colour (tested).
  - _Exception:_ the one colour that comes from data, a roadmap's own colour
    (ADR-009), is set only by the roadmap swatch component, through a documented lint
    exception.
- **Dark mode stays**, as our extension; DHCW has none. Its values are derived from DHCW
  colours where they pass contrast. A Vitest contrast test checks, in both themes, every
  semantic text/background pair (4.5:1) and every control boundary (`--input`) and focus
  pair (3:1). Decorative separators (`--border`, DHCW's `#d8dde0`, about 1.4:1 on white)
  are exempt, as WCAG 1.4.11 exempts them; a boundary someone needs in order to find a
  control uses `--input`.
- **Compact type scale:** DHCW's mobile sizes at every width. Body is 16/24, the h1 is
  32/38, and the smallest text is 14/20. DHCW's desktop sizes (19px body, 48px h1) are
  for public pages; a staff editor needs density.
- **Focus:** DHCW's yellow indicator everywhere, as shared utilities:
  - _fill_, for buttons, links and menu items: yellow fill, dark text, a dark bottom bar;
  - _ring_, for cards and inputs: a 3px yellow outline outside a 2px dark inner
    ring.

  Amended by STY-015 (D5): menu items take the fill, as a DHCW link or button does, not
  the ring.

- **Motion:** minimal, and stilled entirely under `prefers-reduced-motion`. This is
  carried over from ADR-005's superseded bullet and held by the global rule in
  `globals.css`.
- **Branding:** Roboto, the DHCW logo and icon, and DHCW names in English and Welsh
  ("Digital Health and Care Wales" / "Iechyd a Gofal Digidol Cymru"). No NHS branding.
  - The logos are used with the owner's permission, given 2026-11-10. They are not
    covered by DHCW's MIT or OGL licences; their provenance is recorded beside the
    assets.
  - Amended by STY-016 (D8): the one exception is DHCW's own bilingual logo lockup,
    which carries the "GIG Cymru NHS Wales" mark beside the DHCW wordmark. The header
    uses it (`nhsw-logo.svg`) unchanged; nothing else adds NHS branding.
- **Staff deviations from DHCW guidance:**
  - several fields per screen, not one question per page;
  - no full-width buttons in the header;
  - 40px default buttons with a 32px small size (WCAG 2.5.8 needs 24px);
  - no visited-link colour for in-app navigation.
- **Deferred: the dashboard shell** (navy left-hand navigation and a top bar of chips).
  Adopt it in the first record that adds a second top-level destination or the roadmap
  editor, with the roadmaps in its navigation, and amend this ADR then.

  Amended by STY-054 (D2–D11): adopted, as below (_STY-054 amendments_).

- **Rejected:**
  - loading `nhsw.css`: global element styles and a second component system;
  - compiling DHCW's Sass for its tokens: a Sass toolchain to read about forty values;
  - DHCW's desktop type scale;
  - dropping dark mode.

### STY-054 amendments

The dashboard shell is adopted (STY-054 D2): the trigger above passed with STY-029's
families page and EPC-005's editor.

- **Navigation:** DHCW's navy left-hand navigation (the `--sidebar-*` tokens, the same
  in both themes) lists all the roadmaps, each roadmap by family with its colour, and
  the families, categories and organisations, marking the current page (D3).
- **Desktop:** from `lg` it stands at the left, full height as the page scrolls past
  (D7), and folds to a rail of icons and initials, the choice kept in browser storage as
  a convenience (D5). Its width, `--navigation-width`, is 64px folded (`globals.css`) and,
  open, 208px to 400px as the Product Lead drags its right edge (256px to start,
  remembered on this device, STY-064), which `AppShell` sets on the shell's frame since an
  inline style may not carry a custom property; the bars pinned to the screen start after
  it. Card grids take their columns from the room they have (container queries), so a
  1280px desktop has two open at 256px and three folded.
- **Narrower:** a drawer over the page (a Base UI dialog), opened by a menu button at the
  start of the top bar and of a roadmap's sticky strip (D8, D9).
- **Top bar:** DHCW's navy header is the top bar (D9), in place of DHCW's white top bar
  of chips, holding the language and an account menu (D2; STY-056); it and the phase
  banner scroll away (D7).
- The roadmap list stays the home page (D4).

### STY-065 amendments

- **Staff deviation:** the phase banner can be dismissed (STY-065 D4), where DHCW's
  stays. It is in the way on internal staff's second and later visits; it returns
  each time the app is loaded, and nothing is stored to remember the choice. The rest
  of the banner, and that it scrolls away, stand.

### STY-250 amendments

- **Read-only snapshot pinned header:** below `lg`, the sticky-strip navigation menu
  button (STY-054 D8, D9) applies to a roadmap's live shared-draft header only. A
  read-only snapshot's pinned header (STY-250 D5, owner 2026-12-19 R1 #9a) omits a
  fixed menu button so everything below the version banner's dotted line scrolls out of
  view; readers use **Back to shared draft** or scroll to the top bar to open the
  drawer. The top bar's menu button and the live roadmap header's sticky-strip menu
  button stand.

### STY-277 amendments

- **The data-colour exception covers a family's colour, and those offered for one:** the
  offered colours (`family-palette.ts`) are data a family keeps, not part of the theme, so
  they are written as literals outside the token tiers. Only the roadmap swatch component
  paints them, still never behind text, and keeps them in forced colours. A tick or a dot
  may lie on one, at 3:1 or more (`family-palette.test.ts`).

## Consequences

- EPC-003 delivers this. Generated shadcn components drift further from upstream:
  - each touched file notes its deviations;
  - `pnpm lint` flags any newly added component that uses default classes.
- DHCW pins need manual upgrades, and DHCW's frequent releases can leave us behind.
- The dark theme is ours to maintain and test.
- ADR-005's _Visual direction_ bullet is superseded; its stack decisions stand.
