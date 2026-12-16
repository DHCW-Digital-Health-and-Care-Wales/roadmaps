// Shared by apps/editor/build/design-token-lint.ts and apps/public-site/scripts/design-token-lint.ts.

/** Tailwind utilities that take a colour (and, for `text`, a type size). */
export const COLOUR = String.raw`(?:bg|text|border(?:-[xytrblse]|-[bi][se])?|divide|outline|ring(?:-offset)?|inset-ring|(?:inset-|drop-|text-)?shadow|fill|stroke|from|via|to|decoration|caret|accent|placeholder)`

const CLASSES_VARIABLE = String.raw`^\w*(?:[cC]lasses|_CLASSES)$`
export const classListSelector = {
  kind: "variable",
  name: CLASSES_VARIABLE,
  match: [{ type: "strings" }, { type: "objectValues" }],
}

/** A variable lint reads classes from, including the plugin's default names. */
const LINTED_VARIABLE = String.raw`${CLASSES_VARIABLE}|^classNames?$|^styles?$`
/** A class list reaches an element through a `className` value or a `cn()` argument. */
const CLASS_VALUE = String.raw`:matches(JSXAttribute[name.name="className"] > JSXExpressionContainer > .expression, CallExpression[callee.name="cn"] > .arguments)`
/** A branch a condition chooses, not its test. */
const VALUE_PART = String.raw`:matches(ConditionalExpression > .consequent, ConditionalExpression > .alternate, LogicalExpression > .right, LogicalExpression[operator!="&&"] > .left, TemplateLiteral > .expressions, ArrayExpression > .elements)`
/** A class value, or a part of one, two levels deep (`a && (b ? ROWS : "")`). */
const CLASS_VALUES = `:matches(${CLASS_VALUE}, ${CLASS_VALUE} > ${VALUE_PART}, ${CLASS_VALUE} > ${VALUE_PART} > ${VALUE_PART})`
/**
 * A name lint reads no classes from, alone or as a lookup's root (`INDENTS[level]`).
 * Only a `CLASSES_VARIABLE` is read as a map, one level down too; a forwarded
 * `props.className` was linted where it was written.
 */
const UNLINTED_NAME = String.raw`:matches(Identifier:not([name=/${LINTED_VARIABLE}|^undefined$/]), MemberExpression:not([object.name=/${CLASSES_VARIABLE}/], [object.object.name=/${CLASSES_VARIABLE}/], [property.name="className"]))`
export const unlintedClassValue = `${UNLINTED_NAME}${CLASS_VALUES}`
