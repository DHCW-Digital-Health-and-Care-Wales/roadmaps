import { ESLint } from "eslint"
import svelte from "eslint-plugin-svelte"
import tseslint from "typescript-eslint"
import { describe, expect, it } from "vitest"

import {
  noSvelteStore,
  svelteParser,
  svelteRunesConfig,
} from "../eslint.base.ts"

const eslint = new ESLint({
  cwd: import.meta.dirname,
  overrideConfigFile: true,
  overrideConfig: [
    { files: ["**/*.ts"], languageOptions: { parser: tseslint.parser } },
    {
      files: ["**/*.svelte"],
      plugins: { svelte },
      languageOptions: {
        parser: svelteParser,
        parserOptions: {
          parser: tseslint.parser,
          svelteConfig: svelteRunesConfig,
        },
      },
      rules: {
        "svelte/valid-compile": ["error", { ignoreWarnings: false }],
      },
    },
    noSvelteStore,
  ],
})

async function lint(code: string, filePath = "src/example.svelte") {
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? []).map((message) => ({
    ruleId: message.ruleId,
    message: message.message,
  }))
}

describe("Svelte 5 Runes mode enforcement", () => {
  it.each([
    [
      "export let",
      "<script lang='ts'>export let count = 0</script><p>{count}</p>",
    ],
    [
      "$: reactive statement",
      "<script lang='ts'>let count = 1\n$: doubled = count * 2</script><p>{doubled}</p>",
    ],
    ["<slot>", "<div><slot /></div>"],
    [
      "on:click directive",
      "<button type='button' on:click={() => {}}>Go</button>",
    ],
  ])(
    "rejects pure Svelte 4 %s without any rune present",
    async (_label, code) => {
      const messages = await lint(code)
      expect(messages.length).toBeGreaterThan(0)
      expect(messages.every((m) => m.ruleId === "svelte/valid-compile")).toBe(
        true,
      )
    },
  )

  it("accepts a Svelte 5 runes component", async () => {
    const code = [
      "<script lang='ts'>",
      "  import type { Snippet } from 'svelte'",
      "  const { count, children }: { count: number; children: Snippet } = $props()",
      "  const doubled = $derived(count * 2)",
      "</script>",
      "<p>{doubled}</p>",
      "{@render children()}",
    ].join("\n")
    expect(await lint(code)).toEqual([])
  })
})

describe("runes/no-svelte-store", () => {
  it.each([
    [
      "static import in .ts",
      'import { writable } from "svelte/store"',
      "src/state.ts",
    ],
    [
      "static import in .svelte.ts",
      'import { derived } from "svelte/store"',
      "src/state.svelte.ts",
    ],
    [
      "static import in .svelte",
      "<script lang='ts'>import { readable } from 'svelte/store'</script>",
      "src/comp.svelte",
    ],
    [
      "named re-export",
      'export { writable } from "svelte/store"',
      "src/state.ts",
    ],
    ["star re-export", 'export * from "svelte/store"', "src/state.ts"],
    [
      "dynamic import",
      'const mod = await import("svelte/store")',
      "src/state.ts",
    ],
  ])("reports %s", async (_label, code, filePath) => {
    const messages = await lint(code, filePath)
    expect(messages.map((m) => m.ruleId)).toEqual(["runes/no-svelte-store"])
  })

  it("allows svelte and svelte/reactivity imports", async () => {
    const code =
      'import { SvelteSet } from "svelte/reactivity"\nimport { untrack } from "svelte"'
    expect(await lint(code, "src/state.svelte.ts")).toEqual([])
  })
})
