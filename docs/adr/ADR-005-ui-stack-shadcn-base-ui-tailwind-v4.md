# ADR-005: UI stack — shadcn/ui on Base UI with Tailwind CSS v4

- Status: Accepted; _Visual direction_ superseded by ADR-010, the rest stands
- Date: 2026-11-10 (last amended 2026-12-24, STY-248)

## Decision

- Tailwind CSS v4 via `@tailwindcss/vite`, CSS-first config (`@import "tailwindcss"`,
  `@theme`, CSS variables) in `apps/editor/src/styles/globals.css`. No `tailwind.config.js`.
- shadcn/ui initialised with the **Base UI** primitive library (`@base-ui/react`), not
  Radix. Components are added via the shadcn CLI into `apps/editor/src/components/ui/`.
- Icons: `lucide-react`. No toasts (amended in STY-017): the app announces outcomes with
  a callout (the `Alert` component), as DHCW's notification banner does, and `sonner` was
  removed with its last toast. It is at the top of the page, or, on a roadmap's page and
  the shared lists page (amended in STY-248), at the foot of the screen (`PinnedFoot`), in
  view however far down the change was made. A failure stays until the
  next attempt or a dismissal; a confirmation clears itself after a short dwell, paused
  while it is hovered or focused. Write each notice as one concise sentence
  (around 80 characters), adding a short title or second sentence only when a
  failure needs its consequence or a publish confirmation says when the public
  sees the change.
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
