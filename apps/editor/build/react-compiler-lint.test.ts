import { join } from "node:path"

import { ESLint, type Linter } from "eslint"
import tseslint from "typescript-eslint"
import { describe, expect, it } from "vitest"

import { reactCompilerRules } from "./react-compiler-lint.ts"

const EDITOR = join(import.meta.dirname, "..")
const MANUAL_MEMO = "react-compiler/no-manual-memo"
const HOOKLESS_USE = "react-compiler/no-hookless-use-function"

const eslint = new ESLint({
  cwd: EDITOR,
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ["**/*.{ts,tsx}"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
    },
    ...reactCompilerRules,
  ],
})

async function lint(code: string, filePath = "src/features/example.tsx") {
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? []).map((message) => ({
    ruleId: message.ruleId,
    message: message.message,
  }))
}

describe("react-compiler/no-manual-memo", () => {
  it.each([
    [
      "named manual-memo import from react",
      `import { useMemo } from "react"
       export function Probe({ x }: { x: number }) {
         return <span>{useMemo(() => x * 2, [x])}</span>
       }`,
    ],
    [
      "aliased manual-memo import from react",
      `import { memo as wrap } from "react"
       export const Probe = wrap(function Probe() { return <span /> })`,
    ],
    [
      "React namespace manual-memo access",
      `import * as React from "react"
       export function Probe({ x }: { x: number }) {
         const fn = React.useCallback(() => x, [x])
         return <span>{fn()}</span>
       }`,
    ],
    [
      "re-exported useCallback call",
      `import { useCallback } from "./compat"
       export function Probe() {
         const onClick = useCallback(() => {}, [])
         return <button onClick={onClick} />
       }`,
    ],
    [
      "function-level compiler directive",
      `export function Probe() { "use no memo"; return <span /> }`,
    ],
    [
      "module-level compiler directive",
      `"use memo"
       export function Probe() { return <span /> }`,
    ],
  ])("rejects %s", async (_label, code) => {
    const messages = await lint(code)
    expect(messages.map((m) => m.ruleId)).toEqual([MANUAL_MEMO])
  })

  it("allows unrelated local helpers, methods, type-only imports and strings", async () => {
    const code = `
      import type { NamedExoticComponent } from "react"
      export type Box = NamedExoticComponent
      export function format(memo: (value: string) => string) {
        const note = "use no memo"
        return memo(note)
      }
      export function methodCall(store: { memo: () => number }) {
        return store.memo()
      }
    `
    expect(await lint(code)).toEqual([])
  })

  it("ignores test files and src/test/**", async () => {
    const code = `
      import { useMemo } from "react"
      export function Probe() { "use no memo"; return useMemo(() => 1, []) }
    `
    expect(await lint(code, "src/features/example.test.tsx")).toEqual([])
    expect(await lint(code, "src/test/helper.tsx")).toEqual([])
  })
})

describe("react-compiler/no-hookless-use-function", () => {
  it.each([
    [
      "hookless function declaration",
      `export function useFormat(x: number) { return String(x) }`,
    ],
    [
      "hookless variable-assigned named function expression",
      `export const useFormat = function format(x: number) { return String(x) }`,
    ],
    [
      "use* function whose only hook call is inside a nested function",
      `import { useState } from "react"
       export function useFactory() {
         return function Inner() { return useState(0)[0] }
       }`,
    ],
    [
      "self-recursive hookless use* function",
      `export function useCount(n: number): number {
         return n > 0 ? useCount(n - 1) : 0
       }`,
    ],
    [
      "use* function calling non-React .use() middleware",
      `export function usePlugin(app: { use: (name: string) => void }) {
         app.use("logger")
       }`,
    ],
  ])("rejects %s", async (_label, code) => {
    const messages = await lint(code)
    expect(messages.map((m) => m.ruleId)).toEqual([HOOKLESS_USE])
  })

  it("allows real hooks, React 19 use(), member hooks and plain 'use*' words", async () => {
    const code = `
      import * as React from "react"
      import { createContext, use, useState } from "react"
      const Ctx = createContext(0)
      export function useCounter() { return useState(0) }
      export function useContextValue() { return use(Ctx) }
      export function useNamespaceContext() { return React.use(Ctx) }
      export function useRouteId(route: { useParams: () => { id: string } }) {
        return route.useParams().id
      }
      export function user(id: string) { return id }
      export const useful = () => true
    `
    expect(await lint(code)).toEqual([])
  })
})

describe("the editor's lint config", () => {
  it("enables both react-compiler rules on non-test src/ files only", async () => {
    const editorEslint = new ESLint({ cwd: EDITOR })
    const srcConfig = (await editorEslint.calculateConfigForFile(
      "src/lib/use-media-query.ts",
    )) as Linter.Config
    const testConfig = (await editorEslint.calculateConfigForFile(
      "src/lib/errors.test.ts",
    )) as Linter.Config

    expect(srcConfig.rules?.[MANUAL_MEMO]).toEqual([2])
    expect(srcConfig.rules?.[HOOKLESS_USE]).toEqual([2])
    expect(testConfig.rules?.[MANUAL_MEMO]).toBeUndefined()
    expect(testConfig.rules?.[HOOKLESS_USE]).toBeUndefined()
  })
})
