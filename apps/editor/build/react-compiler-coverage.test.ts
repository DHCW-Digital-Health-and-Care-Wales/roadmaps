import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { transformSync } from "@babel/core"
import babelPluginReactCompiler, {
  type Logger,
  type LoggerEvent,
  type SourceLocation,
} from "babel-plugin-react-compiler"
import { describe, expect, it } from "vitest"

const EDITOR = join(import.meta.dirname, "..")
const SRC = join(EDITOR, "src")
const SOURCE_FILE = /\.(?:ts|tsx)$/
const TEST_FILE = /\.(?:test|spec)\.(?:ts|tsx)$/
const EXCLUDED = new Set(["src/routeTree.gen.ts"])

interface Bailout {
  file: string
  kind: string
  detail: string
}

interface CompileSummary {
  compiledFunctions: number
  bailouts: Bailout[]
}

function formatLocation(loc: SourceLocation | null | undefined): string {
  return loc && typeof loc === "object"
    ? `:${String(loc.start.line)}:${String(loc.start.column)}`
    : ""
}

function formatBailout(file: string, event: LoggerEvent): Bailout {
  switch (event.kind) {
    case "CompileError":
      return {
        file,
        kind: event.kind,
        detail: `${event.detail.category}${formatLocation(event.detail.primaryLocation())}: ${event.detail.reason}`,
      }
    case "CompileSkip":
      return {
        file,
        kind: event.kind,
        detail: `${formatLocation(event.loc)} ${event.reason}`.trim(),
      }
    case "CompileDiagnostic":
      return {
        file,
        kind: event.kind,
        detail: `${event.detail.category}: ${event.detail.reason}`,
      }
    case "PipelineError":
      return {
        file,
        kind: event.kind,
        detail: event.data,
      }
    default:
      return {
        file,
        kind: event.kind,
        detail: JSON.stringify(event),
      }
  }
}

/**
 * Compiles one TypeScript/TSX module through `babel-plugin-react-compiler` with the same
 * default options `reactCompilerPreset()` passes, collecting every bailout or skip event.
 */
function compileSource(file: string, source: string): CompileSummary {
  const bailouts: Bailout[] = []
  let compiledFunctions = 0
  let emittedMemoSlots = 0

  const logger: Logger = {
    logEvent(_filename, event) {
      if (event.kind === "CompileSuccess") {
        compiledFunctions += 1
        emittedMemoSlots += event.memoSlots
        return
      }
      if (
        event.kind === "Timing" ||
        event.kind === "AutoDepsDecorations" ||
        event.kind === "AutoDepsEligible"
      ) {
        return
      }
      bailouts.push(formatBailout(file, event))
    },
  }

  const result = transformSync(source, {
    filename: file,
    babelrc: false,
    configFile: false,
    code: false,
    ast: true,
    sourceMaps: false,
    parserOpts: {
      sourceType: "module",
      allowAwaitOutsideFunction: true,
      plugins: file.endsWith(".tsx") ? ["typescript", "jsx"] : ["typescript"],
    },
    plugins: [[babelPluginReactCompiler, { logger }]],
  })

  if (result?.ast == null) {
    bailouts.push({
      file,
      kind: "EmptyResult",
      detail: "Babel returned no compiled AST",
    })
  } else if (
    emittedMemoSlots > 0 &&
    !result.ast.program.body.some(
      (statement) =>
        statement.type === "ImportDeclaration" &&
        statement.source.value === "react/compiler-runtime",
    )
  ) {
    // Module-level opt-out directives (`"use no memo"`) log CompileSuccess before
    // discarding codegen, leaving the AST without the compiler runtime import.
    bailouts.push({
      file,
      kind: "ModuleOptOut",
      detail:
        "Compiled functions produced no react/compiler-runtime output (module-level opt-out)",
    })
  }

  return { compiledFunctions, bailouts }
}

/**
 * Every non-test source module under `apps/editor/src/`, read from disk rather than
 * `import.meta.glob` so `pnpm knip` still reports unused modules.
 */
function editorSourceFiles(): string[] {
  return readdirSync(SRC, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && SOURCE_FILE.test(entry.name))
    .map((entry) => relative(EDITOR, join(entry.parentPath, entry.name)))
    .filter(
      (file) =>
        !TEST_FILE.test(file) &&
        !EXCLUDED.has(file) &&
        !file.startsWith("src/test/"),
    )
    .sort()
}

describe("React Compiler coverage", () => {
  it("compiles every non-test editor source file with zero bailouts", () => {
    const files = editorSourceFiles()
    expect(files).toContain("src/lib/use-media-query.ts")

    const bailouts: Bailout[] = []
    let compiledFunctions = 0

    for (const file of files) {
      const source = readFileSync(join(EDITOR, file), "utf8")
      const summary = compileSource(file, source)
      compiledFunctions += summary.compiledFunctions
      bailouts.push(...summary.bailouts)
    }

    expect(compiledFunctions).toBeGreaterThan(0)
    expect(bailouts).toEqual([])
  }, 60_000)

  it.each([
    [
      "a component with try/finally",
      "src/probe.tsx",
      `export function Probe({ value }: { value: string }) {
        let result = value
        try {
          result = value.trim()
        } finally {
          result = result.toUpperCase()
        }
        return <span>{result}</span>
      }`,
      "CompileError",
    ],
    [
      "a component reading a ref during render",
      "src/probe.tsx",
      `import { useRef } from "react"
      export function Probe() {
        const ref = useRef(0)
        return <span>{ref.current}</span>
      }`,
      "CompileError",
    ],
    [
      "a component with a function-level use no memo directive",
      "src/probe.tsx",
      `export function Probe({ value }: { value: string }) {
        "use no memo"
        return <span>{value}</span>
      }`,
      "CompileSkip",
    ],
    [
      "a file with a module-level use no memo directive",
      "src/probe.tsx",
      `"use no memo"
      export function Probe({ value }: { value: string }) {
        return <span>{value}</span>
      }`,
      "ModuleOptOut",
    ],
  ])("reports %s as a bailout", (_label, file, source, expectedKind) => {
    const { bailouts } = compileSource(file, source)
    expect(bailouts.map((each) => each.kind)).toContain(expectedKind)
  })
})
