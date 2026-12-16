import type { Linter } from "eslint"
import betterTailwindcss from "eslint-plugin-better-tailwindcss"
import { getDefaultSelectors } from "eslint-plugin-better-tailwindcss/defaults"

const classList = String.raw`^\w*(?:[cC]lasses|_CLASSES)$`
const paint = String.raw`(?:bg|text|border(?:-[xytrblse]|-[bi][se])?|divide|outline|ring(?:-offset)?|inset-ring|(?:inset-|drop-|text-)?shadow|fill|stroke|from|via|to|decoration|caret|accent|placeholder)`
const attribute = 'JSXAttribute[name.name="className"] > JSXExpressionContainer'
const classValue = `:matches(${attribute}, ${attribute} > TemplateLiteral)`
const unlintedName = `Identifier:not([name=/${classList}|^className$|^undefined$/])`
const unlintedMap = `MemberExpression:not([object.name=/${classList}/], [object.object.name=/${classList}/], [property.name="className"])`
const unread = `:matches(${unlintedName}, ${unlintedMap})`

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
      selectors: [
        ...getDefaultSelectors(),
        {
          kind: "variable",
          name: classList,
          match: [{ type: "strings" }, { type: "objectValues" }],
        },
      ],
    },
  },
  rules: {
    "better-tailwindcss/no-unknown-classes": "error",
    "better-tailwindcss/no-restricted-classes": [
      "error",
      {
        restrict: [
          {
            pattern: String.raw`(?:^|[-:\[])focus(?:-visible|-within)?(?:/[\w-]+)?[:\]]|(?:^|:)!?(?:ring|inset-ring|outline)(?:-|!?$)`,
            message: "Focus is styled centrally in index.css.",
          },
          {
            pattern: String.raw`(?:^|:)!?${paint}-(?:[\[(]|[^\s/]+/)|(?:^|:)!?\[(?!clip-path:)[\w-]+:|(?:^|:)!?opacity-|--dhcw-`,
            message:
              "Use a semantic public theme role, without opacity modifiers.",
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
        selector: `${classValue} > ${unread}, ${classValue} > ConditionalExpression > ${unread}:not(.test)`,
        message:
          "Name class lists …Classes or …_CLASSES so Tailwind lint reads them.",
      },
    ],
  },
}
