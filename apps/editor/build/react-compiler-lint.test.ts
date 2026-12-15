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
      "useMemo call",
      `import { useMemo } from "react"
       export function Probe({ x }: { x: number }) {
         return <span>{useMemo(() => x * 2, [x])}</span>
       }`,
    ],
    [
      "useCallback call",
      `import { useCallback } from "react"
       export function Probe() {
         const onClick = useCallback(() => {}, [])
         return <button onClick={onClick} />
       }`,
    ],
    [
      "memo call",
      `import { memo } from "react"
       export const Probe = memo(function Probe() { return <span /> })`,
    ],
    [
      "aliased memo import from react",
      `import { memo as wrap } from "react"
       export const Probe = wrap(function Probe() { return <span /> })`,
    ],
    [
      "React.memo call",
      `import * as React from "react"
       export const Probe = React.memo(function Probe() { return <span /> })`,
    ],
    [
      "React.useMemo and React.useCallback calls",
      `import React from "react"
       export function Probe({ x }: { x: number }) {
         const fn = React.useCallback(() => x, [x])
         return <span>{fn()}</span>
       }`,
    ],
    [
      "bare memo() without import",
      `export const Probe = memo(function Probe() { return <span /> })`,
    ],
    [
      "computed React['memo'] call",
      `import * as R from "react"
       export const Probe = R["memo"](function Probe() { return <span /> })`,
    ],
    [
      "indirect reference to imported useMemo",
      `import { useMemo } from "react"
       export function Probe({ x }: { x: number }) {
         const cache = useMemo
         return <span>{cache(() => x * 2, [x])}</span>
       }`,
    ],
    [
      "indirect reference to React.useCallback",
      `import * as React from "react"
       export function Probe({ x }: { x: number }) {
         const cache = React.useCallback
         const fn = cache(() => x, [x])
         return <span>{fn()}</span>
       }`,
    ],
  ])("rejects %s", async (_label, code) => {
    const messages = await lint(code)
    expect(messages.map((m) => m.ruleId)).toEqual([MANUAL_MEMO])
  })

  it.each([
    [
      "function-level 'use memo'",
      `export function Probe() { "use memo"; return <span /> }`,
    ],
    [
      "function-level 'use no memo'",
      `export function Probe() { "use no memo"; return <span /> }`,
    ],
    [
      "function-level 'use no forget'",
      `export function Probe() { "use no forget"; return <span /> }`,
    ],
    [
      "function-level 'use forget'",
      `export function Probe() { "use forget"; return <span /> }`,
    ],
    [
      "module-level 'use no memo'",
      `"use no memo"
       export function Probe() { return <span /> }`,
    ],
  ])("rejects %s directive", async (_label, code) => {
    const messages = await lint(code)
    expect(messages.map((m) => m.ruleId)).toEqual([MANUAL_MEMO])
  })

  it("allows unrelated local helpers or strings", async () => {
    const code = `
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
      "hookless arrow function",
      `export const useFormat = (x: number) => String(x)`,
    ],
    [
      "hookless function expression",
      `export const useFormat = function (x: number) { return String(x) }`,
    ],
    [
      "hookless named function expression",
      `export const useFormat = function format(x: number) { return String(x) }`,
    ],
    [
      "use* function that only calls a hook inside a nested function",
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

  it.each([
    [
      "calls a built-in React hook",
      `import { useState } from "react"
       export function useCounter() { return useState(0) }`,
    ],
    [
      "calls React 19 use()",
      `import { createContext, use } from "react"
       const Ctx = createContext(0)
       export function useValue() { return use(Ctx) }`,
    ],
    [
      "calls React.use()",
      `import * as React from "react"
       const Ctx = React.createContext(0)
       export function useValue() { return React.use(Ctx) }`,
    ],
    [
      "calls another custom hook",
      `export function useDerived(useSource: () => number) { return useSource() + 1 }`,
    ],
    [
      "calls a member hook like Route.useParams()",
      `export function useRouteId(route: { useParams: () => { id: string } }) {
         return route.useParams().id
       }`,
    ],
    [
      "plain function starting with lowercase 'use' word (user / useful)",
      `export function user(id: string) { return id }
       export const useful = () => true`,
    ],
    [
      "TypeScript overload signatures backed by a real hook",
      `import { useState } from "react"
       export function useTyped(x: string): string
       export function useTyped(x: number): number
       export function useTyped(x: string | number) { return useState(x)[0] }`,
    ],
  ])("allows %s", async (_label, code) => {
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
