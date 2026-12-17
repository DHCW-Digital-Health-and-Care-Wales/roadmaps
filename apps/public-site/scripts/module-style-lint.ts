import { fileURLToPath } from "node:url"
import type { Config } from "stylelint"
import approved from "../../../packages/design-tokens/approved.json" with { type: "json" }

const roles = Object.keys(approved["public-site"])

const moduleRules: Config["rules"] = {
  // Unlayered hover and selected styles could outrank global keyboard focus.
  "rule-nesting-at-rule-required-list": ["layer"],
  "layer-name-pattern": "^components$",
  "at-rule-disallowed-list": ["apply", "custom-media"],
  "value-type-custom-property-required-list": [
    ["color"],
    { ignoreValues: [/^(?:currentcolor|transparent)$/i] },
  ],
  // Check literals too: resolving a var() leaves its unused fallback unchecked.
  "color-no-hex": true,
  "color-named": "never",
  "function-disallowed-list": [
    /^(?:rgba?|hsla?|hwb|(?:ok)?(?:lab|lch)|color|color-mix|light-dark|device-cmyk)$/i,
    /^(?:brightness|contrast|grayscale|hue-rotate|invert|opacity|saturate|sepia)$/i,
  ],
  "declaration-property-custom-property-allowed-list": { "/.*/": roles },
  // A single font role supplies the size, line height and family together.
  "declaration-property-value-allowed-list": {
    font: [/^var\(--type-[\w-]+\)$/],
    "font-weight": [/^var\(--font-weight-[\w-]+\)$/],
  },
  // Contrast assumes unmodified roles and opacity; global focus owns outlines.
  "property-disallowed-list": [
    ...roles,
    /^(?:font-size|font-family|line-height)$/i,
    /^outline(?:-|$)/i,
    /^(?:opacity|mix-blend-mode|background-blend-mode)$/i,
  ],
  "declaration-no-important": true,
  "selector-pseudo-class-disallowed-list": [/^focus(?:-visible|-within)?$/i],
}

const breakpoints = fileURLToPath(
  new URL("../src/breakpoints.css", import.meta.url),
)
const siteStyles: Config = {
  referenceFiles: [
    breakpoints,
    // Resolve aliases so a var() in one shadow doesn't hide a literal in another.
    fileURLToPath(import.meta.resolve("@roadmaps/design-tokens/tokens.css")),
    fileURLToPath(new URL("../src/index.css", import.meta.url)),
  ],
  rules: {
    "media-feature-name-disallowed-list": [
      /^(?:(?:min|max)-)?(?:width|height)$/i,
    ],
    "no-unknown-custom-media": true,
    "at-rule-disallowed-list": ["custom-media"],
  },
  overrides: [
    { files: breakpoints, rules: { "at-rule-disallowed-list": null } },
    { files: "**/*.module.css", rules: moduleRules },
  ],
}

export default siteStyles
