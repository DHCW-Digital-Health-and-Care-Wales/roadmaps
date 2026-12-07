---
name: shadcn
description: Adding, composing or restyling editor UI components (forms, dialogs, menus, Base UI parts) under `apps/editor/src/components/ui/`.
---

# shadcn/ui in the editor

The generated components in `apps/editor/src/components/ui/` define the contract: style `base-nova`, primitives from Base UI, Tailwind v4, `lucide` icons (`apps/editor/components.json`, ADR-005). There is no Radix: no `@radix-ui/*` import and no `asChild`.

- Keep a generated component close to upstream: edit it only for a reason the diff makes obvious, and say why in its header comment (ADR-010).
- List `apps/editor/src/components/ui/` before reaching for a component. A component not there is one `add` away and arrives with its own files; import only what is installed.
- Route every user-facing string, `aria-label` and title through `t()` in English and Welsh (ADR-008); `components/ui` carries no copy.
- Show an outcome as an `Alert` at the top of the page in view, as `apps/editor/src/features/auth/components/auth-notice.tsx` does; the editor has no toasts (ADR-005).
- Style with the semantic tokens of `apps/editor/src/styles/globals.css` (ADR-010); read `apps/editor/src/styles/AGENTS.md` before adding a token.

## Commands

Run the local binary from the repository root, never `npx`, `dlx` or a `@latest` tag (they bypass the lockfile and its release-age wait). Write `shadcn` below as `apps/editor/node_modules/.bin/shadcn`, and pass `--cwd apps/editor` to every subcommand.

- `shadcn info --json --cwd apps/editor`: config, aliases, `iconLibrary`, `tailwindVersion` and installed components.
- `shadcn docs <component> --cwd apps/editor`: documentation and example URLs; fetch them before building or fixing a component, rather than guessing its API.
- `shadcn add <name> --cwd apps/editor`: add a component; then read each added file against the rules below and replace any icon import with `lucide-react`.
- `shadcn add <name> --dry-run --cwd apps/editor`: list the files an add or update touches; review a `globals.css` change against `apps/editor/src/styles/AGENTS.md`.
- `shadcn add <name> --diff <file> --cwd apps/editor`: compare upstream with the local file; keep local changes and apply the upstream ones by hand. Use `--overwrite` only with the user's approval.

## Principles

- Use an installed component before custom markup, and a built-in variant before a class.
- Use `className` for layout only (`max-w-md`, `mt-4`); never recolour or retype a component.
- Compose parts as upstream does; `render` replaces `asChild`.

## Rules by branch

- Colours, spacing, `cn()`, stacking: `rules/styling.md`.
- Triggers and `render`, `nativeButton`, and the parts whose API differs from Radix (Select, ToggleGroup, Slider, Accordion): `rules/base-ui.md`.
- Dialogs, menus and other overlays, groups, callouts, empty states, loading, Card, Tabs, Avatar: `rules/composition.md`.
- Form fields (`FormField`), the choice of control and input groups: `rules/forms.md`.
- Icons in buttons and menus: `rules/icons.md`.
