/**
 * React Compiler lint guards for non-test `apps/editor/src/` modules (CHO-109; review by
 * 2027-06-15 whether they have caught regressions since).
 *
 * Defined as dedicated rules rather than `no-restricted-imports` / `no-restricted-syntax`
 * because `apps/editor/eslint.config.ts` sets per-layer `no-restricted-imports` blocks
 * and `design-token-lint.ts` sets `no-restricted-syntax`, each replacing earlier options.
 *
 * - `react-compiler/no-manual-memo`: forbids `useMemo`, `useCallback`, `memo`/`React.memo`,
 *   and compiler directives (`"use memo"`, `"use no memo"`, `"use forget"`, `"use no forget"`).
 * - `react-compiler/no-hookless-use-function`: forbids `use*` functions that call no React
 *   hook (including React 19's `use()`, which valid context accessors use; hooks that call
 *   only bare `use()` and allocate or derive fresh values are rejected separately by
 *   `build/react-compiler-coverage.test.ts` since `babel-plugin-react-compiler@1.0.0` skips
 *   them).
 */
import type { AST, Linter, Rule } from "eslint"

import { sources } from "./layering-lint.ts"

const MANUAL_MEMO_APIS = new Set(["useMemo", "useCallback", "memo"])
const FORBIDDEN_DIRECTIVES = new Set([
  "use memo",
  "use no memo",
  "use forget",
  "use no forget",
])
const HOOK_NAME = /^use[A-Z0-9]/
const TYPE_WRAPPER = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSTypeAssertion",
])

interface ReactImports {
  readonly named: ReadonlyMap<string, string>
  readonly namespaces: ReadonlySet<string>
}

type NodeWithParent = Rule.Node
interface MaybeTypeImport {
  importKind?: string
}
interface AnyExpression {
  type: string
}

function isTypeOnly(node: object): boolean {
  return (node as MaybeTypeImport).importKind === "type"
}

function isHookDeclarationName(name: string): boolean {
  return HOOK_NAME.test(name)
}

function memberPropertyName(
  node: Extract<Rule.Node, { type: "MemberExpression" }>,
): string | null {
  if (!node.computed && node.property.type === "Identifier") {
    return node.property.name
  }
  if (
    node.computed &&
    node.property.type === "Literal" &&
    typeof node.property.value === "string"
  ) {
    return node.property.value
  }
  return null
}

function isLocalBinding(
  context: Rule.RuleContext,
  node: Rule.Node,
  name: string,
): boolean {
  let scope: ReturnType<typeof context.sourceCode.getScope> | null =
    context.sourceCode.getScope(node)
  while (scope) {
    if (scope.set.has(name)) return true
    scope = scope.upper
  }
  return false
}

function isReactNamespace(
  context: Rule.RuleContext,
  imports: ReactImports,
  object: Extract<Rule.Node, { type: "Identifier" }>,
): boolean {
  return (
    imports.namespaces.has(object.name) ||
    (object.name === "React" && !isLocalBinding(context, object, object.name))
  )
}

function collectReactImports(program: AST.Program): ReactImports {
  const named = new Map<string, string>()
  const namespaces = new Set<string>()

  for (const statement of program.body) {
    if (
      statement.type !== "ImportDeclaration" ||
      isTypeOnly(statement) ||
      statement.source.value !== "react"
    ) {
      continue
    }
    for (const specifier of statement.specifiers) {
      if (isTypeOnly(specifier)) continue
      if (
        specifier.type === "ImportNamespaceSpecifier" ||
        specifier.type === "ImportDefaultSpecifier"
      ) {
        namespaces.add(specifier.local.name)
      } else {
        const importedName =
          specifier.imported.type === "Identifier"
            ? specifier.imported.name
            : String(specifier.imported.value)
        named.set(specifier.local.name, importedName)
      }
    }
  }

  return { named, namespaces }
}

const noManualMemo: Rule.RuleModule = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      manualMemo:
        "Do not use {{name}} manually: React Compiler memoises editor components and hooks automatically.",
      directive:
        'Do not write the "{{directive}}" directive: React Compiler compiles every editor component and hook without manual directives.',
    },
  },
  create(context) {
    let reactImports: ReactImports = {
      named: new Map(),
      namespaces: new Set(),
    }

    return {
      Program(node) {
        reactImports = collectReactImports(node)
      },
      ImportDeclaration(node) {
        if (isTypeOnly(node) || node.source.value !== "react") return
        for (const specifier of node.specifiers) {
          if (isTypeOnly(specifier) || specifier.type !== "ImportSpecifier") {
            continue
          }
          const importedName =
            specifier.imported.type === "Identifier"
              ? specifier.imported.name
              : String(specifier.imported.value)
          if (MANUAL_MEMO_APIS.has(importedName)) {
            context.report({
              node: specifier,
              messageId: "manualMemo",
              data: { name: importedName },
            })
          }
        }
      },
      MemberExpression(node) {
        if (node.object.type !== "Identifier") return
        const property = memberPropertyName(node)
        if (
          property &&
          MANUAL_MEMO_APIS.has(property) &&
          isReactNamespace(
            context,
            reactImports,
            node.object as Extract<Rule.Node, { type: "Identifier" }>,
          )
        ) {
          context.report({
            node,
            messageId: "manualMemo",
            data: { name: `React.${property}` },
          })
        }
      },
      CallExpression(node) {
        const { callee } = node
        if (callee.type !== "Identifier") return
        if (reactImports.named.has(callee.name)) return

        if (
          callee.name === "useMemo" ||
          callee.name === "useCallback" ||
          (callee.name === "memo" &&
            !isLocalBinding(context, callee as Rule.Node, callee.name))
        ) {
          context.report({
            node,
            messageId: "manualMemo",
            data: { name: callee.name },
          })
        }
      },
      ExpressionStatement(node) {
        if (
          node.expression.type === "Literal" &&
          typeof node.expression.value === "string" &&
          FORBIDDEN_DIRECTIVES.has(node.expression.value)
        ) {
          context.report({
            node,
            messageId: "directive",
            data: { directive: node.expression.value },
          })
        }
      },
    }
  },
}

type FunctionNode = Extract<
  Rule.Node,
  {
    type:
      "FunctionDeclaration" | "FunctionExpression" | "ArrowFunctionExpression"
  }
>

function hookNameOf(node: FunctionNode): string | null {
  if (node.type === "FunctionDeclaration") {
    // `export default function () {}` parses as a FunctionDeclaration with `id: null`
    // even though `@types/estree` types `FunctionDeclaration.id` as non-null.
    const id = node.id as { name: string } | null
    return id && isHookDeclarationName(id.name) ? id.name : null
  }
  if (
    node.type === "FunctionExpression" &&
    node.id &&
    isHookDeclarationName(node.id.name)
  ) {
    return node.id.name
  }

  let child: NodeWithParent = node
  let parent: NodeWithParent | null = node.parent
  while (parent && TYPE_WRAPPER.has((parent as AnyExpression).type)) {
    child = parent
    parent = parent.parent
  }
  if (!parent) return null

  let candidate: string | undefined
  if (
    parent.type === "VariableDeclarator" &&
    parent.init === child &&
    parent.id.type === "Identifier"
  ) {
    candidate = parent.id.name
  } else if (
    (parent.type === "Property" || parent.type === "MethodDefinition") &&
    !parent.computed &&
    parent.key.type === "Identifier"
  ) {
    candidate = parent.key.name
  } else if (
    parent.type === "AssignmentExpression" &&
    parent.right === child &&
    parent.left.type === "Identifier"
  ) {
    candidate = parent.left.name
  }

  return candidate && isHookDeclarationName(candidate) ? candidate : null
}

const noHooklessUseFunction: Rule.RuleModule = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      hookless:
        "'{{name}}' starts with 'use' but calls no React hook: rename it so React Compiler and readers do not treat it as a hook.",
    },
  },
  create(context) {
    let reactImports: ReactImports = {
      named: new Map(),
      namespaces: new Set(),
    }
    const stack: {
      node: Rule.Node
      name: string | null
      callsHook: boolean
    }[] = []

    function enterFunction(node: FunctionNode) {
      stack.push({ node, name: hookNameOf(node), callsHook: false })
    }

    function exitFunction() {
      const entry = stack.pop()
      if (entry?.name && !entry.callsHook) {
        context.report({
          node: entry.node,
          messageId: "hookless",
          data: { name: entry.name },
        })
      }
    }

    function isHookCall(
      callee: Extract<Rule.Node, { type: "CallExpression" }>["callee"],
      currentName: string | null,
    ): boolean {
      if (callee.type === "Identifier") {
        if (callee.name === currentName) return false
        const imported = reactImports.named.get(callee.name)
        if (
          imported === "use" ||
          (imported !== undefined && isHookDeclarationName(imported))
        ) {
          return true
        }
        if (isHookDeclarationName(callee.name)) return true
        return (
          callee.name === "use" &&
          !isLocalBinding(context, callee as Rule.Node, callee.name)
        )
      }

      if (callee.type === "MemberExpression") {
        const property = memberPropertyName(
          callee as Extract<Rule.Node, { type: "MemberExpression" }>,
        )
        if (!property) return false
        if (isHookDeclarationName(property)) return true
        return (
          property === "use" &&
          callee.object.type === "Identifier" &&
          isReactNamespace(
            context,
            reactImports,
            callee.object as Extract<Rule.Node, { type: "Identifier" }>,
          )
        )
      }

      return false
    }

    return {
      Program(node) {
        reactImports = collectReactImports(node)
      },
      FunctionDeclaration: enterFunction,
      "FunctionDeclaration:exit": exitFunction,
      FunctionExpression: enterFunction,
      "FunctionExpression:exit": exitFunction,
      ArrowFunctionExpression: enterFunction,
      "ArrowFunctionExpression:exit": exitFunction,
      CallExpression(node) {
        const current = stack.at(-1)
        if (!current || current.callsHook) return
        if (isHookCall(node.callee, current.name)) {
          current.callsHook = true
        }
      },
    }
  },
}

const reactCompilerPlugin = {
  rules: {
    "no-manual-memo": noManualMemo,
    "no-hookless-use-function": noHooklessUseFunction,
  },
}

export const reactCompilerRules: Linter.Config[] = [
  {
    files: [sources()],
    ignores: [
      "src/**/*.{test,spec}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}",
      "src/test/**",
    ],
    plugins: { "react-compiler": reactCompilerPlugin },
    rules: {
      "react-compiler/no-manual-memo": "error",
      "react-compiler/no-hookless-use-function": "error",
    },
  },
]
