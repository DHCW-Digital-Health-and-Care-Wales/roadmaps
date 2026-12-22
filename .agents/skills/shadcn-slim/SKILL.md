---
name: shadcn-slim
description: Build or restyle editor UI with shadcn and Base UI. Use when adding, composing or restyling components under apps/editor/src/components/ui/.
---

Build the requested interaction so it feels native to the editor. Start with the
components in `apps/editor/src/components/ui/`, the editor's configuration and the
upstream Base UI examples for this setup. Compose the existing parts and variants
wherever they fit.

If something is missing, run `pnpm dlx shadcn <subcommand> --cwd apps/editor`
from the repo root (never `npx` or `@latest`) to bring it in. Preserve local
changes and ask before overwriting them. Keep generated code close to upstream
and explain any necessary departures. Check the result in context against the
editor's design and accessibility conventions.
