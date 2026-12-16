import type { Linter } from "eslint"
import betterTailwindcss from "eslint-plugin-better-tailwindcss"
import { getDefaultSelectors } from "eslint-plugin-better-tailwindcss/defaults"

import {
  classListSelector,
  COLOUR,
  unlintedClassValue,
} from "../../../eslint.design-tokens.ts"

// The three decorative roadmap accents take their colour from the snapshot.
const property = "value.expression.properties.0"
const dataStyle = [
  "[value.expression.properties.length=1]",
  `[${property}.computed=false]`,
  `[${property}.key.name=/^(backgroundColor|borderBottomColor)$/]`,
  `[${property}.value.computed=false]`,
  `[${property}.value.object.name="meta"]`,
  `[${property}.value.property.name="colour"]`,
].join("")

export const designTokenRules: Linter.Config = {
  files: ["src/**/*.{ts,tsx}"],
  ignores: ["src/**/*.test.{ts,tsx}"],
  plugins: { "better-tailwindcss": betterTailwindcss },
  settings: {
    "better-tailwindcss": {
      entryPoint: "src/index.css",
      selectors: [...getDefaultSelectors(), classListSelector],
    },
  },
  rules: {
    "better-tailwindcss/no-unknown-classes": "error",
    "better-tailwindcss/no-restricted-classes": [
      "error",
      {
        restrict: [
          {
            pattern: String.raw`(?:^|:)!|!$`,
            message: "Important utilities can override the shared focus style.",
          },
          {
            pattern: String.raw`(?:^|[-:\[])focus(?:-visible|-within)?(?:/[\w-]+)?[:\]]|(?:^|:)!?(?:ring|inset-ring|outline)(?:-|!?$)`,
            message: "Focus is styled centrally in index.css.",
          },
          {
            pattern: String.raw`(?:^|:)!?${COLOUR}-(?:[\[(]|[^\s/]+/)|(?:^|:)!?\[(?!clip-path:)[\w-]+:|--(?:dhcw|app-category)-`,
            message:
              "Use a semantic public theme role, without opacity modifiers.",
          },
          {
            pattern: String.raw`(?:^|:)-?(?:backdrop-)?(?:filter-[\[(]|(?:brightness|contrast|grayscale|hue-rotate|invert|opacity|saturate|sepia|mix-blend|bg-blend)(?:-[^:]+)?$)`,
            message: "Filters and blending can change the checked colours.",
          },
        ],
      },
    ],
    "no-restricted-syntax": [
      "error",
      {
        selector: `JSXAttribute[name.name="style"]:not(${dataStyle}), JSXAttribute[name.name=/^(fill|stroke|color|stopColor)$/]:not([value.value=/^(none|currentColor)$/])`,
        message: "Only a roadmap's decorative data colour is set inline.",
      },
      {
        selector: unlintedClassValue,
        message:
          "Name class lists …Classes or …_CLASSES so Tailwind lint reads them.",
      },
    ],
  },
}
