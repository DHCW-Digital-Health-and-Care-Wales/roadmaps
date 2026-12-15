/**
 * React Compiler lint guards for `apps/editor/src/`:
 *
 * - `react-compiler/no-manual-memo`: React Compiler memoises components and hooks
 *   automatically, so manual `useMemo`, `useCallback`, `memo` / `React.memo`, and
 *   compiler directives (`"use memo"`, `"use no memo"`, `"use forget"`, `"use no forget"`)
 *   are forbidden in non-test source files.
 * - `react-compiler/no-hookless-use-function`: a function named `use*` that calls no
 *   React hook (counting React 19's `use()`) misleads both React Compiler and readers;
 *   give it a plain helper name instead.
 */
import type { Linter, Rule } from "eslint"

import { sources } from "./layering-lint.ts"

const MANUAL_MEMO_APIS = new Set(["useMemo", "useCallback", "memo"])
const FORBIDDEN_DIRECTIVES = new Set([
  "use memo",
  "use no memo",
  "use forget",
  "use no forget",
])
const HOOK_NAME = /^use[A-Z0-9]/

interface AstNode {
  type: string
  parent?: AstNode | null
  name?: string
  value?: unknown
  id?: AstNode | null
  key?: AstNode | null
  init?: AstNode | null
  right?: AstNode | null
  left?: AstNode | null
  object?: AstNode
  property?: AstNode
  computed?: boolean
  callee?: AstNode
  expression?: AstNode
  source?: AstNode
  specifiers?: readonly AstNode[]
  imported?: AstNode
  local?: AstNode
  importKind?: string
}

function isHookDeclarationName(name: string): boolean {
  return HOOK_NAME.test(name)
}

function memberPropertyName(node: AstNode): string | null {
  if (node.type !== "MemberExpression") return null
  if (!node.computed && node.property?.type === "Identifier") {
    return node.property.name ?? null
  }
  if (
    node.computed &&
    node.property?.type === "Literal" &&
    typeof node.property.value === "string"
  ) {
    return node.property.value
  }
  return null
}

function isLocalBinding(context: Rule.RuleContext, node: Rule.Node): boolean {
  const name = (node as unknown as AstNode).name
  if (!name) return false
  let scope: ReturnType<typeof context.sourceCode.getScope> | null =
    context.sourceCode.getScope(node)
  while (scope) {
    if (scope.set.has(name)) return true
    scope = scope.upper
  }
  return false
}

function collectReactImports(program: AstNode): {
  named: Map<string, string>
  namespaces: Set<string>
} {
  const named = new Map<string, string>()
  const namespaces = new Set<string>()
  const body = (program as unknown as { body?: readonly AstNode[] }).body ?? []
  for (const statement of body) {
    if (
      statement.type !== "ImportDeclaration" ||
      statement.importKind === "type" ||
      statement.source?.value !== "react"
    ) {
      continue
    }
    for (const specifier of statement.specifiers ?? []) {
      if (specifier.importKind === "type") continue
      const localName = specifier.local?.name
      if (!localName) continue
      if (
        specifier.type === "ImportNamespaceSpecifier" ||
        specifier.type === "ImportDefaultSpecifier"
      ) {
        namespaces.add(localName)
      } else if (specifier.type === "ImportSpecifier") {
        const importedName =
          specifier.imported?.type === "Identifier"
            ? specifier.imported.name
            : typeof specifier.imported?.value === "string"
              ? specifier.imported.value
              : undefined
        if (importedName) named.set(localName, importedName)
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
        "Do not call {{name}} manually: React Compiler memoises editor components and hooks automatically.",
      directive:
        'Do not write the "{{directive}}" directive: React Compiler compiles every editor component and hook without manual directives.',
    },
  },
  create(context) {
    let reactImports = {
      named: new Map<string, string>(),
      namespaces: new Set<string>(),
    }

    return {
      Program(node) {
        reactImports = collectReactImports(node)
      },
      CallExpression(node) {
        const callee = (node as unknown as AstNode).callee
        if (!callee) return

        if (callee.type === "Identifier" && callee.name) {
          const imported = reactImports.named.get(callee.name)
          if (imported && MANUAL_MEMO_APIS.has(imported)) {
            context.report({
              node,
              messageId: "manualMemo",
              data: { name: imported },
            })
            return
          }
          if (
            callee.name === "useMemo" ||
            callee.name === "useCallback" ||
            (callee.name === "memo" &&
              !isLocalBinding(context, callee as unknown as Rule.Node))
          ) {
            context.report({
              node,
              messageId: "manualMemo",
              data: { name: callee.name },
            })
            return
          }
        }

        if (
          callee.type === "MemberExpression" &&
          callee.object?.type === "Identifier" &&
          callee.object.name
        ) {
          const property = memberPropertyName(callee)
          if (!property || !MANUAL_MEMO_APIS.has(property)) return
          const objectName = callee.object.name
          const isReactObject =
            reactImports.namespaces.has(objectName) ||
            (objectName === "React" &&
              !isLocalBinding(context, callee.object as unknown as Rule.Node))
          if (isReactObject) {
            context.report({
              node,
              messageId: "manualMemo",
              data: { name: `React.${property}` },
            })
          }
        }
      },
      ExpressionStatement(node) {
        const expression = (node as unknown as AstNode).expression
        if (
          expression?.type === "Literal" &&
          typeof expression.value === "string" &&
          FORBIDDEN_DIRECTIVES.has(expression.value)
        ) {
          context.report({
            node,
            messageId: "directive",
            data: { directive: expression.value },
          })
        }
      },
    }
  },
}

const TYPE_WRAPPER = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSTypeAssertion",
])

function hookNameOf(node: AstNode): string | null {
  if (node.id?.type === "Identifier" && node.id.name) {
    return isHookDeclarationName(node.id.name) ? node.id.name : null
  }
  let child = node
  let parent = node.parent
  while (parent && TYPE_WRAPPER.has(parent.type)) {
    child = parent
    parent = parent.parent
  }
  if (!parent) return null

  let candidate: string | undefined
  if (
    parent.type === "VariableDeclarator" &&
    parent.init === child &&
    parent.id?.type === "Identifier"
  ) {
    candidate = parent.id.name
  } else if (
    (parent.type === "Property" || parent.type === "MethodDefinition") &&
    !parent.computed &&
    parent.key?.type === "Identifier"
  ) {
    candidate = parent.key.name
  } else if (
    parent.type === "AssignmentExpression" &&
    parent.right === child &&
    parent.left?.type === "Identifier"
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
    let reactImports = {
      named: new Map<string, string>(),
      namespaces: new Set<string>(),
    }
    const stack: {
      node: Rule.Node
      name: string | null
      callsHook: boolean
    }[] = []

    function enterFunction(node: Rule.Node) {
      stack.push({
        node,
        name: hookNameOf(node as unknown as AstNode),
        callsHook: false,
      })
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

    function isHookCall(callee: AstNode, currentName: string | null): boolean {
      if (callee.type === "Identifier" && callee.name) {
        if (callee.name === currentName) return false
        const imported = reactImports.named.get(callee.name)
        if (
          imported === "use" ||
          (imported && isHookDeclarationName(imported))
        ) {
          return true
        }
        if (isHookDeclarationName(callee.name)) return true
        if (
          callee.name === "use" &&
          !isLocalBinding(context, callee as unknown as Rule.Node)
        ) {
          return true
        }
        return false
      }

      if (callee.type === "MemberExpression") {
        const property = memberPropertyName(callee)
        if (!property) return false
        if (isHookDeclarationName(property)) return true
        if (
          property === "use" &&
          callee.object?.type === "Identifier" &&
          callee.object.name
        ) {
          const objectName = callee.object.name
          return (
            reactImports.namespaces.has(objectName) ||
            (objectName === "React" &&
              !isLocalBinding(context, callee.object as unknown as Rule.Node))
          )
        }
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
        const callee = (node as unknown as AstNode).callee
        if (callee && isHookCall(callee, current.name)) {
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
