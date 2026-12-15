/**
 * Keeps UI primitives under `src/components/ui/` in charge of their own look and size:
 * callers outside `src/components/ui/` and tests may pass layout classes only, never
 * colour, typography, border, radius, padding, gap, height, size, shadow or animation
 * overrides (`shadcn/no-restyle`, CHO-108).
 *
 * `build/design-token-lint.ts` stays the sole owner of ADR-010 token, focus, and
 * inline-style checks; no other rule from `@shadcn/lint` is enabled here.
 */
import { plugin as shadcn } from "@shadcn/lint"
import type { Linter } from "eslint"

export const primitiveRestyleRules: Linter.Config[] = [
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}", "src/test/**", "src/components/ui/**"],
    plugins: { shadcn },
    rules: {
      "shadcn/no-restyle": [
        "error",
        {
          allow: ["layout"],
          // `@shadcn/lint` classifies height and `size-*` under layout; styled
          // primitives own their height and icon-box size too (CHO-108 S1).
          deny: ["h", "min-h", "max-h", "size"],
          contracts: [
            {
              // Loading placeholders take their caller's height and size; colour,
              // animation and radius (`shape`) stay owned by `src/components/ui/skeleton.tsx`.
              pattern: "^Skeleton$",
              allow: ["layout"],
              deny: [],
            },
            {
              // Disclosure containers (`src/components/ui/collapsible.tsx`) carry no
              // layout or spacing of their own; visual variants (`details`) stay owned
              // by the primitive, so callers may pass layout and spacing only.
              pattern: "^Collapsible(?:Content)?$",
              allow: ["layout", "spacing"],
            },
          ],
        },
      ],
    },
  },
]
