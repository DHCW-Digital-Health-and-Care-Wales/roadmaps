import type { Config } from "stylelint"
import approved from "../../../packages/design-tokens/approved.json" with { type: "json" }

const roles = Object.keys(approved["public-site"])

export const moduleStyleRules: Config = {
  rules: {
    "at-rule-disallowed-list": ["apply"],
    "value-type-custom-property-required-list": [
      ["color"],
      { ignoreValues: [/^currentcolor$/i] },
    ],
    // Stylelint cannot always infer the type of a value containing var().
    "color-no-hex": true,
    "color-named": "never",
    "function-disallowed-list": [
      /^(?:rgba?|hsla?|hwb|(?:ok)?(?:lab|lch)|color|color-mix|light-dark|device-cmyk)$/i,
    ],
    "declaration-property-custom-property-allowed-list": { "/.*/": roles },
    // A module must not mask the global focus treatment, even on hover.
    "property-disallowed-list": [...roles, /^outline(?:-|$)/i, "opacity"],
    "declaration-no-important": true,
    "selector-pseudo-class-disallowed-list": [/^focus(?:-visible|-within)?$/i],
  },
}
