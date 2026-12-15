---
name: shadcn
description: Adding, composing or restyling editor UI components (forms, dialogs, menus, bits-ui parts) under `apps/editor/src/components/ui/`.
---

# UI primitives in the editor (`bits-ui` + DHCW tokens)

The Svelte 5 primitives in `apps/editor/src/components/ui/` define the contract: headless
primitives from `bits-ui`, Tailwind CSS v4 with DHCW semantic tokens
(`apps/editor/src/styles/globals.css`, ADR-010, ADR-022), and `@lucide/svelte` icons.
There is no Radix, no Base UI, no `asChild` and no React shadcn CLI.

- List `apps/editor/src/components/ui/` before building anything; each primitive lives in
  its own kebab-case folder with an `index.ts` barrel (`button/`, `dialog/`,
  `dropdown-menu/`, …) and exports only what the editor uses (`knip`).
- Document deliberate DHCW look or accessibility behaviour in each primitive's header
  comment (ADR-010).
- Follow `apps/editor/AGENTS.md` (_Conventions_) for copy through `useTranslation().t()`
  and for semantic tokens; `apps/editor/src/components/ui/` carries no copy (pass labels
  such as `closeLabel` via props).
- Keep every primitive compliant with strict CSP `style-src 'self'` (ADR-020, ADR-022):
  strip and apply `bits-ui`'s computed `props.style` via
  `apps/editor/src/components/ui/csp-style.ts` (`stripStyleProp` +
  `{@attach cssomStyle(...)}`) so no inline `style="..."` attribute is ever written.

## Principles

- Use an installed component before custom markup, and a built-in variant before a class.
- Use `class` for layout only (`max-w-md`, `mt-4`); never recolour or retype a component.
- Compose triggers and close parts with `bits-ui`'s `{#snippet child({ props })}` pattern
  rather than wrapping one interactive element inside another.

## Rules by branch

- Colours, spacing, `cn()`, stacking: `rules/styling.md`.
- `bits-ui` `child` snippets, controlled/uncontrolled bindings, CSP style attachment,
  modal background/focus helpers and adding new primitives: `rules/bits-ui.md`.
- Dialogs, menus and other overlays, groups, callouts and outcomes, empty states,
  loading: `rules/composition.md`.
- Form fields (`FormField`), the choice of control and input groups: `rules/forms.md`.
- Icons in buttons and menus: `rules/icons.md`.
