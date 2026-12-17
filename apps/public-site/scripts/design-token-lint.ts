import type { Linter } from "eslint"
import { unlintedClassValue } from "../../../eslint.design-tokens.ts"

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

// Match class values, not module keys, comparisons or the space in join(" ").
const literalClass = [
  'JSXAttribute[name.name="className"] ',
  String.raw`:matches(Literal[value=/\S/], TemplateLiteral)`,
  ":not(MemberExpression[computed=true] *)",
  ":matches(.value, .expression, .consequent, .alternate, ",
  'LogicalExpression > .right, LogicalExpression[operator!="&&"] > .left, ',
  'BinaryExpression[operator="+"] > *, ArrayExpression > .elements, CallExpression > .arguments)',
].join("")

export const designTokenRules: Linter.Config = {
  files: ["src/**/*.{ts,tsx}"],
  ignores: ["src/**/*.test.{ts,tsx}"],
  rules: {
    "no-restricted-syntax": [
      "error",
      {
        selector: `JSXAttribute[name.name="style"]:not(${dataStyle}), JSXAttribute[name.name=/^(fill|stroke|color|stopColor)$/]:not([value.value=/^(none|currentColor)$/])`,
        message: "Only a roadmap's decorative data colour is set inline.",
      },
      {
        selector: literalClass,
        message: "Use a CSS Module instead of a literal class name.",
      },
      {
        selector: unlintedClassValue,
        message: "Use a CSS Module named *Classes or forward className.",
      },
    ],
  },
}
