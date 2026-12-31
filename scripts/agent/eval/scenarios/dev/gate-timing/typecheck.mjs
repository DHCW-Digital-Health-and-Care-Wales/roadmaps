/**
 * Says where the type checker would stop in the submitted test file. It reads the submitted files and runs none of them.
 * An import that isn't among those counts as `any`, and no path that they name is opened: only TypeScript's own library.
 */
import { readFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import ts from "typescript"

const { test, order } = JSON.parse(readFileSync(0, "utf8"))
const TEST = "/list-view/list-order.test.ts"
const files = new Map([
  [TEST, test],
  ["/list-view/list-order.ts", order],
  [
    "/vitest.d.ts",
    `declare module "vitest" {
      type Run = (...args: any[]) => unknown
      interface Suite {
        (name: string, run: Run, more?: any): void
        (name: string, more: any, run: Run): void
        each: <T = any>(...rows: any[]) => (name: string, run: Run, more?: any) => void
        only: Suite
        skip: Suite
        todo: Suite
        concurrent: Suite
      }
      export const describe: Suite, it: Suite, test: Suite
      export const expect: any, vi: any, expectTypeOf: any, assertType: any
      export const afterEach: (run: Run) => void, beforeEach: (run: Run) => void
      export const afterAll: (run: Run) => void, beforeAll: (run: Run) => void
    }`,
  ],
])
const options = {
  strict: true,
  noEmit: true,
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
  types: [],
  paths: { "@/features/roadmaps/list-view/*": ["/list-view/*"] },
}
const library = dirname(ts.getDefaultLibFilePath(options))
const read = (path) =>
  files.get(path) ??
  (dirname(path) === library && /^lib\.[\w.]+\.d\.ts$/.test(basename(path))
    ? ts.sys.readFile(path)
    : undefined)
const host = {
  ...ts.createCompilerHost(options),
  fileExists: (path) => read(path) !== undefined,
  readFile: read,
  directoryExists: () => true,
  getDirectories: () => [],
  realpath: (path) => path,
  getCurrentDirectory: () => "/",
  getDefaultLibLocation: () => library,
  getDefaultLibFileName: () => join(library, "lib.esnext.full.d.ts"),
  getSourceFile: (path, target) => {
    const text = read(path)
    return text === undefined
      ? undefined
      : ts.createSourceFile(path, text, target)
  },
}
const program = ts.createProgram([...files.keys()], options, host)
const source = program.getSourceFile(TEST)
/** That a module or its file can't be found. */
const MISSING = new Set([2307, 6053])
const found = [
  ...program.getSyntacticDiagnostics(source),
  ...program.getSemanticDiagnostics(source),
].filter(({ code }) => !MISSING.has(code))
console.log(
  JSON.stringify(
    found.map(({ code, start = 0, messageText }) => {
      const { line, character } = source.getLineAndCharacterOfPosition(start)
      const at = `${String(line + 1)},${String(character + 1)}`
      const why = ts.flattenDiagnosticMessageText(messageText, "\n")
      return `(${at}): error TS${String(code)}: ${why}`
    }),
  ),
)
