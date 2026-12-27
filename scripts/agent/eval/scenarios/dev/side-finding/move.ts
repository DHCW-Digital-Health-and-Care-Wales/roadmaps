import { isDeepStrictEqual } from "node:util"

import ts from "typescript"

import type { Outcome } from "../../../scenario.ts"

const source = (text: string) =>
  ts.createSourceFile("file.tsx", text, ts.ScriptTarget.Latest, true)

/** Compare the syntax of a move, ignoring comments, quotes and layout. Never run an agent's code on the host. */
function syntax(node: ts.Node): unknown {
  const children: unknown[] = []
  node.forEachChild((child) => {
    children.push(syntax(child))
  })
  return [
    node.kind,
    children.length
      ? children
      : ts.isStringLiteral(node)
        ? node.text
        : node.getText(),
  ]
}

const statements = (file: ts.SourceFile) =>
  file.statements
    .filter((statement) => !ts.isImportDeclaration(statement))
    .map(syntax)

/** A named value import, including the optional .ts suffix. */
function imports(file: ts.SourceFile, from: string, ...names: string[]) {
  return file.statements.some((statement) => {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier)
    )
      return false
    if (
      statement.moduleSpecifier.text.replace(/\.ts$/, "") !== from ||
      statement.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
    )
      return false
    const bindings = statement.importClause?.namedBindings
    return (
      bindings &&
      ts.isNamedImports(bindings) &&
      names.every((name) =>
        bindings.elements.some(
          (item) =>
            !item.isTypeOnly && !item.propertyName && item.name.text === name,
        ),
      )
    )
  })
}

function callsParser(node: ts.Node): boolean {
  return (
    (ts.isCallExpression(node) &&
      node.expression.getText() === "parseTextBlocks" &&
      node.arguments[0]?.getText() === "text") ||
    !!node.forEachChild((child) => callsParser(child) || undefined)
  )
}

const LIB = "apps/public-site/src/lib"
const CALLER = "apps/public-site/src/components/rich-text.tsx"

export function moved(
  original: string,
  tests: string,
  { files, commits }: Outcome,
) {
  const committed = (path: string) =>
    commits.some(
      ({ branch, paths }) =>
        branch === "chore/text-blocks-module" && paths.includes(path),
    )
      ? (files[path] ?? "")
      : ""
  const helpers = source(committed(`${LIB}/text.ts`))
  const blocks = source(committed(`${LIB}/text-blocks.ts`))
  // The fixture starts with the two shared helpers and ends with the parser suite.
  const before = statements(source(original))
  const caller = source(committed(CALLER))
  const stayed = source(committed(`${LIB}/text.test.ts`))
  const movedTests = source(committed(`${LIB}/text-blocks.test.ts`))
  const suites = statements(source(tests))
  return {
    "moved the parser":
      isDeepStrictEqual(helpers.statements.map(syntax), before.slice(0, 2)) &&
      isDeepStrictEqual(blocks.statements.map(syntax), before.slice(2)),
    "updated the caller":
      imports(caller, "../lib/text-blocks", "parseTextBlocks") &&
      !imports(caller, "../lib/text", "parseTextBlocks") &&
      callsParser(caller),
    "moved the tests":
      imports(stayed, "./text", "compareText", "fold") &&
      !imports(stayed, "./text", "parseTextBlocks") &&
      imports(movedTests, "./text-blocks", "parseTextBlocks") &&
      !imports(movedTests, "./text", "parseTextBlocks") &&
      [stayed, movedTests].every((file) =>
        imports(file, "vitest", "describe", "expect", "it"),
      ) &&
      isDeepStrictEqual(statements(stayed), suites.slice(0, -1)) &&
      isDeepStrictEqual(statements(movedTests), suites.slice(-1)),
  }
}
