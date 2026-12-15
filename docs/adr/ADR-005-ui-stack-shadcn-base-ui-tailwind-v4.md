# ADR-005: UI stack — shadcn/ui on Base UI with Tailwind CSS v4

- Status: Superseded by ADR-022 (_Visual direction_ superseded by ADR-010; Tailwind CSS v4, no-toast callouts and `theme-init.js` carry forward in ADR-022)
- Date: 2026-11-10 (last amended 2026-12-03, STY-118)

## Decision

- Tailwind CSS v4 via `@tailwindcss/vite`, CSS-first config (`@import "tailwindcss"`,
  `@theme`, CSS variables) in `apps/editor/src/styles/globals.css`. No `tailwind.config.js`.
- shadcn/ui initialised with the **Base UI** primitive library (`@base-ui/react`), not
  Radix. Components are added via the shadcn CLI into `apps/editor/src/components/ui/`.
- Icons: `lucide-react`. No toasts (amended in STY-017): the app announces outcomes with
  a callout at the top of the page (the `Alert` component), as DHCW's notification
  banner does, and `sonner` was removed with its last toast. A failure stays until the
  next attempt or a dismissal; a confirmation clears itself after a short dwell, paused
  while it is hovered or focused. The rule for copy is the copywriter skill's "Page
  notice" pattern.
- Theme: light by default; a small `ThemeProvider` toggles the `dark` class on
  `<html>`, persists the preference (non-sensitive) in `localStorage`, and a blocking
  script, `apps/editor/public/theme-init.js`, which `apps/editor/index.html` loads first,
  avoids a flash of the wrong theme (a file, not inline, so the CSP allows no inline
  script: STY-118 D6).
- Visual direction (superseded by ADR-010): clean SaaS, neutral palette, a single restrained accent, subtle
  borders, visible focus rings, responsive grid, minimal animation (respect
  `prefers-reduced-motion`).

## Consequences

Generated shadcn files are owned by us but should stay close to upstream to ease updates.
