/**
 * Copy lint for Svelte templates (ADR-008): all interface text comes from the i18n
 * catalogues, never literal template text or literal user-facing attributes.
 */
import type { Linter, Rule } from "eslint"

/** Attributes whose value is shown or read to the user. */
const USER_FACING_ATTRIBUTE =
  /^(?:aria-label|aria-description|aria-roledescription|aria-valuetext|aria-placeholder|title|alt|placeholder|label)$/

/** `<meta name="…">` / `<meta property="…">` values whose `content` is user-facing copy. */
const USER_FACING_META_NAMES = new Set([
  "description",
  "og:description",
  "og:title",
  "og:site_name",
  "twitter:description",
  "twitter:title",
])

/** `<input type="…">` values whose `value` attribute is a visible button label. */
const BUTTON_INPUT_TYPES = new Set(["submit", "button", "reset"])

/** Any Unicode letter: catches English and Welsh words (`ŵ`, `ŷ`), allows punctuation and numbers. */
const HAS_LETTER = /\p{L}/u

/** Single lowercase ASCII identifier/kebab token (e.g. `"full"`, `"rail"`), allowed as a snippet enum arg. */
const IDENTIFIER_TOKEN = /^[a-z][a-z0-9_-]*$/

/** Mustache parents that are attributes, directives or non-rendered blocks, not template text. */
const NON_TEMPLATE_MUSTACHE_PARENTS = new Set([
  "SvelteAttribute",
  "SvelteDirective",
  "SvelteStyleDirective",
  "SvelteSpecialDirective",
  "SvelteSpreadAttribute",
  "SvelteShorthandAttribute",
  "SvelteAttachTag",
  "SvelteStyleElement",
  "SvelteScriptElement",
])

interface AstNode {
  type: string
  parent?: AstNode | null
  value?: unknown
  name?: string | { name?: string }
  key?: AstNode & { name?: string }
  expression?: AstNode
  expressions?: readonly AstNode[]
  argument?: AstNode
  arguments?: readonly AstNode[]
  attributes?: readonly AstNode[]
  properties?: readonly AstNode[]
  computed?: boolean
  quasis?: readonly (AstNode & {
    value?: { cooked?: string | null; raw?: string }
  })[]
  consequent?: AstNode
  alternate?: AstNode
  left?: AstNode
  right?: AstNode
  operator?: string
}

function isAstNode(value: unknown): value is AstNode {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof value.type === "string"
  )
}

function hasLetter(text: string): boolean {
  return HAS_LETTER.test(text.trim())
}

function isUserFacingText(
  text: string,
  allowIdentifierToken: boolean,
): boolean {
  const trimmed = text.trim()
  if (!HAS_LETTER.test(trimmed)) return false
  if (allowIdentifierToken && IDENTIFIER_TOKEN.test(trimmed)) return false
  return true
}

function elementName(node: AstNode): string | undefined {
  return typeof node.name === "string" ? node.name : node.name?.name
}

function unwrapExpression(
  expr: AstNode | null | undefined,
): AstNode | null | undefined {
  let current = expr
  while (
    current &&
    (current.type === "TSAsExpression" ||
      current.type === "TSSatisfiesExpression" ||
      current.type === "TSNonNullExpression" ||
      current.type === "TSTypeAssertion" ||
      current.type === "ChainExpression")
  ) {
    current = current.expression
  }
  return current
}

function staticAttributeValue(
  startTag: AstNode,
  attrName: string,
): string | undefined {
  for (const attr of startTag.attributes ?? []) {
    if (
      attr.type !== "SvelteAttribute" ||
      attr.key?.name?.toLowerCase() !== attrName
    ) {
      continue
    }
    if (!Array.isArray(attr.value) || attr.value.length !== 1) return undefined
    const part: unknown = attr.value[0]
    if (!isAstNode(part)) return undefined
    if (part.type === "SvelteLiteral" && typeof part.value === "string") {
      return part.value.trim().toLowerCase()
    }
    if (part.type === "SvelteMustacheTag") {
      const inner = unwrapExpression(part.expression)
      if (inner?.type === "Literal" && typeof inner.value === "string") {
        return inner.value.trim().toLowerCase()
      }
    }
    return undefined
  }
  return undefined
}

function isUserFacingAttribute(
  key: string,
  startTag: AstNode | null | undefined,
): boolean {
  if (USER_FACING_ATTRIBUTE.test(key)) return true
  if (startTag?.type !== "SvelteStartTag") return false
  const element = startTag.parent
  if (element?.type !== "SvelteElement") return false
  const tag = elementName(element)?.toLowerCase()
  if (tag === "meta" && key === "content") {
    const metaKind =
      staticAttributeValue(startTag, "name") ??
      staticAttributeValue(startTag, "property")
    return metaKind !== undefined && USER_FACING_META_NAMES.has(metaKind)
  }
  if (tag === "input" && key === "value") {
    const inputType = staticAttributeValue(startTag, "type")
    return inputType !== undefined && BUTTON_INPUT_TYPES.has(inputType)
  }
  return false
}

function propertyKeyName(prop: AstNode): string | undefined {
  if (prop.computed) return undefined
  if (prop.key?.type === "Identifier") return prop.key.name
  if (prop.key?.type === "Literal" && typeof prop.key.value === "string") {
    return prop.key.value
  }
  return undefined
}

function isInsideScriptOrStyle(node: AstNode): boolean {
  for (let current = node.parent; current; current = current.parent) {
    if (
      current.type === "SvelteStyleElement" ||
      current.type === "SvelteScriptElement"
    ) {
      return true
    }
    if (current.type === "SvelteElement") {
      const name = elementName(current)
      if (name === "style" || name === "script") return true
    }
  }
  return false
}

const noLiteralString: Rule.RuleModule = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      literal:
        'Literal user-facing string "{{text}}": read interface copy from the i18n catalogues (ADR-008).',
    },
  },
  create(context) {
    function report(node: AstNode, text: string) {
      context.report({
        node: node as unknown as Rule.Node,
        messageId: "literal",
        data: { text: text.trim() },
      })
    }

    function checkExpression(
      expr: AstNode | null | undefined,
      allowIdentifierToken = false,
    ) {
      const inner = unwrapExpression(expr)
      if (!inner) return
      switch (inner.type) {
        case "Literal":
          if (
            typeof inner.value === "string" &&
            isUserFacingText(inner.value, allowIdentifierToken)
          ) {
            report(inner, inner.value)
          }
          return
        case "TemplateLiteral":
          for (const quasi of inner.quasis ?? []) {
            const text = quasi.value?.cooked ?? quasi.value?.raw ?? ""
            if (isUserFacingText(text, allowIdentifierToken)) {
              report(quasi, text)
            }
          }
          for (const part of inner.expressions ?? []) {
            checkExpression(part, allowIdentifierToken)
          }
          return
        case "ConditionalExpression":
          checkExpression(inner.consequent, allowIdentifierToken)
          checkExpression(inner.alternate, allowIdentifierToken)
          return
        case "LogicalExpression":
          if (inner.operator !== "&&") {
            checkExpression(inner.left, allowIdentifierToken)
          }
          checkExpression(inner.right, allowIdentifierToken)
          return
        case "BinaryExpression":
          if (inner.operator === "+") {
            checkExpression(inner.left, allowIdentifierToken)
            checkExpression(inner.right, allowIdentifierToken)
          }
          return
      }
    }

    function checkSpreadObject(
      expr: AstNode | null | undefined,
      startTag: AstNode | null | undefined,
    ) {
      const inner = unwrapExpression(expr)
      if (!inner) return
      switch (inner.type) {
        case "ObjectExpression":
          for (const prop of inner.properties ?? []) {
            if (prop.type === "SpreadElement") {
              checkSpreadObject(prop.argument, startTag)
            } else if (prop.type === "Property") {
              const key = propertyKeyName(prop)
              if (
                key &&
                isUserFacingAttribute(key, startTag) &&
                isAstNode(prop.value)
              ) {
                checkExpression(prop.value)
              }
            }
          }
          return
        case "ConditionalExpression":
          checkSpreadObject(inner.consequent, startTag)
          checkSpreadObject(inner.alternate, startTag)
          return
        case "LogicalExpression":
          if (inner.operator !== "&&") {
            checkSpreadObject(inner.left, startTag)
          }
          checkSpreadObject(inner.right, startTag)
          return
      }
    }

    return {
      SvelteText(node: AstNode) {
        if (isInsideScriptOrStyle(node)) return
        if (typeof node.value === "string" && hasLetter(node.value)) {
          report(node, node.value)
        }
      },
      SvelteAttribute(node: AstNode) {
        const key = node.key?.name
        if (!key || !isUserFacingAttribute(key, node.parent)) return
        if (!Array.isArray(node.value)) return
        for (const part of node.value) {
          if (!isAstNode(part)) continue
          if (part.type === "SvelteLiteral") {
            if (typeof part.value === "string" && hasLetter(part.value)) {
              report(part, part.value)
            }
          } else if (part.type === "SvelteMustacheTag") {
            checkExpression(part.expression)
          }
        }
      },
      SvelteSpreadAttribute(node: AstNode) {
        checkSpreadObject(node.argument, node.parent)
      },
      SvelteRenderTag(node: AstNode) {
        const call = unwrapExpression(node.expression)
        if (call?.type !== "CallExpression") return
        for (const arg of call.arguments ?? []) {
          checkExpression(arg, true)
        }
      },
      SvelteMustacheTag(node: AstNode) {
        if (
          !node.parent ||
          NON_TEMPLATE_MUSTACHE_PARENTS.has(node.parent.type)
        ) {
          return
        }
        if (isInsideScriptOrStyle(node)) return
        checkExpression(node.expression)
      },
    }
  },
}

export interface NoLiteralStringsOptions {
  /** Glob patterns exempt from the copy rule, such as tests and shared primitives. */
  ignores?: string[]
}

/** Forbid literal user-facing copy in `.svelte` templates and user-facing attributes. */
export function noLiteralStringsInSvelte({
  ignores = [],
}: NoLiteralStringsOptions = {}): Linter.Config {
  return {
    files: ["src/**/*.svelte"],
    ignores,
    plugins: { i18n: { rules: { "no-literal-string": noLiteralString } } },
    rules: { "i18n/no-literal-string": "error" },
  }
}
