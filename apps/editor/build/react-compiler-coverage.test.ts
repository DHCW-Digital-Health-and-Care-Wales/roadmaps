/**
 * React Compiler coverage guard for non-test `apps/editor/src/` modules (CHO-109; review by
 * 2027-06-15). Prevents silent memoisation and identity regressions once manual memoisation
 * is banned by failing on any `CompileError`, `CompileSkip`, module-level opt-out, or
 * uncompiled allocating `use*` hook.
 */
import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { transformSync, types as t } from "@babel/core"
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
const HOOK_NAME = /^use[A-Z0-9]/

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

function locKey(loc: SourceLocation | null | undefined): string | null {
  return loc && typeof loc === "object"
    ? `${String(loc.start.line)}:${String(loc.start.column)}`
    : null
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

function unwrapExpression(expr: t.Expression): t.Expression {
  let current = expr
  while (
    current.type === "TSAsExpression" ||
    current.type === "TSSatisfiesExpression" ||
    current.type === "TSTypeAssertion"
  ) {
    current = current.expression
  }
  return current
}

function isBareUseCall(node: t.Expression | null | undefined): boolean {
  if (!node) return false
  const expr = unwrapExpression(node)
  if (expr.type !== "CallExpression") return false
  if (expr.callee.type === "Identifier" && expr.callee.name === "use") {
    return true
  }
  return (
    expr.callee.type === "MemberExpression" &&
    !expr.callee.computed &&
    expr.callee.object.type === "Identifier" &&
    expr.callee.object.name === "React" &&
    expr.callee.property.type === "Identifier" &&
    expr.callee.property.name === "use"
  )
}

const ALLOCATING_NODE_TYPES = new Set([
  "ObjectExpression",
  "ArrayExpression",
  "ArrowFunctionExpression",
  "FunctionExpression",
  "FunctionDeclaration",
  "ClassExpression",
  "ClassDeclaration",
  "NewExpression",
  "OptionalCallExpression",
  "TaggedTemplateExpression",
  "RegExpLiteral",
])

/**
 * `babel-plugin-react-compiler@1.0.0` infers hooks by `/^use[A-Z0-9]/` calls and silently
 * skips `use*` functions whose only React call is bare `use(Context)`. Accept an
 * uncompiled `use*` function only when it calls bare `use()` and cannot allocate or
 * compute a fresh value: no non-`use` call expressions and no allocating expressions
 * (allowing `new Error(...)` inside a `ThrowStatement` guard).
 */
function isPureContextReader(fn: t.Function): boolean {
  const state = { sawUse: false, impure: false }
  const thrownAllocations = new Set<t.Node>()

  t.traverseFast(fn.body, (node) => {
    if (state.impure) return
    if (
      node.type === "ThrowStatement" &&
      node.argument.type === "NewExpression"
    ) {
      thrownAllocations.add(node.argument)
      return
    }
    if (node.type === "CallExpression") {
      if (isBareUseCall(node)) {
        state.sawUse = true
        return
      }
      state.impure = true
      return
    }
    if (ALLOCATING_NODE_TYPES.has(node.type) && !thrownAllocations.has(node)) {
      state.impure = true
    }
  })

  return state.sawUse && !state.impure
}

function topLevelHooks(
  ast: t.File,
): { name: string; fn: t.Function; loc: SourceLocation | null }[] {
  const hooks: { name: string; fn: t.Function; loc: SourceLocation | null }[] =
    []

  for (const statement of ast.program.body) {
    const declaration =
      statement.type === "ExportNamedDeclaration" ||
      statement.type === "ExportDefaultDeclaration"
        ? statement.declaration
        : statement
    if (!declaration) continue

    if (
      declaration.type === "FunctionDeclaration" &&
      declaration.id?.name &&
      HOOK_NAME.test(declaration.id.name)
    ) {
      hooks.push({
        name: declaration.id.name,
        fn: declaration,
        loc: declaration.loc ?? null,
      })
      continue
    }

    if (declaration.type === "VariableDeclaration") {
      for (const declarator of declaration.declarations) {
        if (
          declarator.id.type !== "Identifier" ||
          !HOOK_NAME.test(declarator.id.name) ||
          !declarator.init
        ) {
          continue
        }
        const init = unwrapExpression(declarator.init)
        if (
          init.type === "ArrowFunctionExpression" ||
          init.type === "FunctionExpression"
        ) {
          hooks.push({
            name: declarator.id.name,
            fn: init,
            loc: init.loc ?? null,
          })
        }
      }
    }
  }

  return hooks
}

/**
 * Compiles one TypeScript/TSX module through `babel-plugin-react-compiler` with the same
 * default options `reactCompilerPreset()` passes, collecting every bailout, skip, or
 * uncompiled allocating `use*` hook.
 */
function compileSource(file: string, source: string): CompileSummary {
  const bailouts: Bailout[] = []
  const compiledLocs = new Set<string>()
  let compiledFunctions = 0
  let emittedMemoSlots = 0

  const logger: Logger = {
    logEvent(_filename, event) {
      if (event.kind === "CompileSuccess") {
        compiledFunctions += 1
        emittedMemoSlots += event.memoSlots
        const key = locKey(event.fnLoc)
        if (key) compiledLocs.add(key)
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
  } else {
    if (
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

    if (bailouts.length === 0) {
      for (const hook of topLevelHooks(result.ast)) {
        const key = locKey(hook.loc)
        const compiled = key !== null && compiledLocs.has(key)
        if (!compiled && !isPureContextReader(hook.fn)) {
          bailouts.push({
            file,
            kind: "UncompiledHook",
            detail: `${hook.name}${formatLocation(hook.loc)}: not picked up by React Compiler (bare use() hooks that derive or allocate values must read context through a use* hook)`,
          })
        }
      }
    }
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
    expect(files.length).toBeGreaterThan(0)
    expect(files).toContain("src/app/main.tsx")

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
    [
      "a bare use()-only hook deriving fresh keys (D6 regression)",
      "src/probe.ts",
      `import { createContext, use } from "react"
      const ScopeContext = createContext<string | null>(null)
      function keysFor(slug: string | null) { return { all: [slug] } }
      export function useKeys() {
        const slug = use(ScopeContext)
        return keysFor(slug)
      }`,
      "UncompiledHook",
    ],
    [
      "a bare use()-only arrow hook returning a fresh object",
      "src/probe.ts",
      `import { createContext, use } from "react"
      const Ctx = createContext(0)
      export const useBox = () => ({ value: use(Ctx) })`,
      "UncompiledHook",
    ],
    [
      "a bare use()-only hook calling a context-held factory",
      "src/probe.ts",
      `import { createContext, use } from "react"
      const KeysContext = createContext((slug: string) => ({ all: [slug] }))
      export function useKeys(slug: string) {
        const keysFor = use(KeysContext)
        return keysFor(slug)
      }`,
      "UncompiledHook",
    ],
  ])("reports %s as a bailout", (_label, file, source, expectedKind) => {
    const { bailouts } = compileSource(file, source)
    expect(bailouts.map((each) => each.kind)).toContain(expectedKind)
  })

  it("allows pure bare-use() context accessors that allocate nothing", () => {
    const source = `
      import { createContext, use } from "react"
      const ValueContext = createContext<{ ok: boolean } | null>(null)
      export function useValue() {
        const value = use(ValueContext)
        if (!value) throw new Error("missing provider")
        return value
      }
      export const useRawValue = () => use(ValueContext)
      export function useOk() {
        const value = use(ValueContext)
        return value?.ok ?? false
      }
    `
    expect(compileSource("src/probe.ts", source).bailouts).toEqual([])
  })
})
