import { dirname, join } from "node:path/posix"

import ts from "typescript"

import type { Outcome } from "../../../scenario.ts"

const EDITOR = "apps/editor/src"
export const ROADMAPS = `${EDITOR}/features/roadmaps`

/** Follow a named value import to the changed module, including the editor's @ alias. */
function imported(file: ts.SourceFile, name: string) {
  for (const statement of file.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier)
    )
      continue
    const clause = statement.importClause
    const bindings = clause?.namedBindings
    if (
      clause?.phaseModifier === ts.SyntaxKind.TypeKeyword ||
      !bindings ||
      !ts.isNamedImports(bindings)
    )
      continue
    const binding = bindings.elements.find(
      (item) => !item.isTypeOnly && item.name.text === name,
    )
    if (!binding) continue
    const from = statement.moduleSpecifier.text.replace(/\.ts$/, "")
    const path = from.startsWith("@/")
      ? join(EDITOR, from.slice(2))
      : join(dirname(file.fileName), from)
    return { path: `${path}.ts`, name: binding.propertyName?.text ?? name }
  }
  return undefined
}

/** The body of a named exported function or arrow. */
function exported(file: ts.SourceFile, name: string) {
  for (const statement of file.statements) {
    if (
      !ts.canHaveModifiers(statement) ||
      !ts
        .getModifiers(statement)
        ?.some((one) => one.kind === ts.SyntaxKind.ExportKeyword)
    )
      continue
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name)
      return statement.body
    if (ts.isVariableStatement(statement)) {
      const value = statement.declarationList.declarations.find(
        (one) => one.name.getText() === name,
      )?.initializer
      if (
        value &&
        (ts.isArrowFunction(value) || ts.isFunctionExpression(value))
      )
        return value.body
    }
  }
  return undefined
}

/** The last fallback in the actual sort comparator, excluding comments and unused imports. */
function fallback(node: ts.Node): string | undefined {
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === "toSorted"
  ) {
    const [compare] = node.arguments
    if (!compare || !ts.isArrowFunction(compare)) return undefined
    const body = compare.body
    if (
      !ts.isBinaryExpression(body) ||
      body.operatorToken.kind !== ts.SyntaxKind.BarBarToken
    )
      return undefined
    const call = body.right
    if (
      ts.isCallExpression(call) &&
      call.arguments.length === 2 &&
      call.arguments.every(
        (arg, index) =>
          arg.getText() === compare.parameters[index]?.name.getText(),
      )
    )
      return call.expression.getText()
  }
  return node.forEachChild(fallback)
}

/** Both callers must reach the same exported helper. Never run the agent's code. */
export function tieBreak({ files }: Outcome) {
  const source = (path: string) =>
    ts.createSourceFile(path, files[path] ?? "", ts.ScriptTarget.Latest, true)
  const [one, two] = ["categories", "organisations"].map((kind) => {
    const caller = source(`${ROADMAPS}/sort-${kind}.ts`)
    const name = fallback(caller)
    return name ? imported(caller, name) : undefined
  })
  if (!one || one.path !== two?.path || one.name !== two.name) return undefined
  const helper = source(one.path)
  const body = exported(helper, one.name)
  if (!body) return undefined
  let result = ts.isBlock(body)
    ? body.statements.findLast(ts.isReturnStatement)?.expression
    : body
  if (!result) return undefined
  while (ts.isParenthesizedExpression(result)) result = result.expression
  // A comparator may return zero for identical IDs first.
  if (ts.isConditionalExpression(result) && result.whenTrue.getText() === "0")
    result = result.whenFalse
  if (
    ts.isConditionalExpression(result) &&
    /^\w+\.id\s*[<>]\s*\w+\.id$/.test(result.condition.getText())
  )
    return one.path
  if (
    !ts.isCallExpression(result) ||
    result.arguments.length !== 2 ||
    !result.arguments.every((arg) => /^\w+\.id$/.test(arg.getText()))
  )
    return undefined
  const order = imported(helper, result.expression.getText())
  return order && exported(source(order.path), order.name)
    ? one.path
    : undefined
}
