import { readdirSync } from "node:fs"
import { join } from "node:path"

import { ESLint } from "eslint"
import { describe, expect, it } from "vitest"

const EDITOR = join(import.meta.dirname, "..")
const EXPRESSION = "layering/no-restricted-import-expressions"
const BOUNDARY_RULES = new Set(["no-restricted-imports", EXPRESSION])

/**
 * The editor's own config, running the two rules that hold the boundary
 * (build/layering-lint.ts). Neither reads
 * types, and the parser's project service fails when one file is linted again with new
 * text, so it is off.
 */
const eslint = new ESLint({
  cwd: EDITOR,
  ruleFilter: ({ ruleId }) => BOUNDARY_RULES.has(ruleId),
  overrideConfig: {
    languageOptions: { parserOptions: { projectService: false } },
  },
})

/** The rules that report `code`, linted as the existing file `filePath` would hold it. */
async function reports(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? []).map(
    ({ ruleId, message }) => ruleId ?? message,
  )
}

/**
 * A file of every folder under `src/` but `infrastructure/`, and one at its root. Each
 * layer's block sets both import rules anew, so each is tried.
 */
const OUTSIDE = [
  "src/app/main.tsx",
  "src/components/theme/theme-preference.ts",
  "src/domain/roadmap/roadmap.ts",
  "src/features/auth/use-session-warning.ts",
  "src/i18n/index.ts",
  "src/lib/errors.ts",
  "src/routes/__root.tsx",
  "src/styles/tokens.test.ts",
  "src/test/setup.ts",
  "src/vite-env.d.ts",
]

/** Folders with no TypeScript to lint. */
const WITHOUT_TYPESCRIPT = new Set(["src/assets"])
const REPRESENTATIVE = "src/domain/roadmap/roadmap.ts"
const STATIC_PROBE = `import { zErrorResponse } from "@roadmaps/api-types"`
const DEFERRED_PROBE = `export const load = () => import("@roadmaps/api-types")`

const STATIC = [
  STATIC_PROBE,
  `import type { ErrorCode } from "@roadmaps/api-types"`,
  `import { zErrorCode } from "@roadmaps/api-types/src/generated/zod.gen.ts"`,
  `export * from "@roadmaps/api-types"`,
  `export { zErrorCode } from "../../../../packages/api-types/src/index.ts"`,
  `import type { ErrorCode } from "../../../packages/api-types"`,
  `import schemas from "../../../node_modules/@roadmaps/api-types/src/index.ts"`,
  // Spellings TypeScript and Vite resolve to the folder all the same.
  `export * from "../../../../packages/./api-types/src/index.ts"`,
  `export * from "../../../../packages//api-types/src/index.ts"`,
  `export * from "../../../../packages/other/../api-types/src/index.ts"`,
  // Vite's queries and fragments name the same module.
  `import source from "@roadmaps/api-types?raw"`,
  `export * from "../../../../packages/api-types#fragment"`,
]

const DEFERRED = [
  DEFERRED_PROBE,
  "export const load = () => import(`@roadmaps/api-types`)",
  `export const load = () => import("../../../../packages/api-types/src/index.ts")`,
  "export const load = (name: string) => import(`@roadmaps/api-types/${name}`)",
  `export type Code = import("@roadmaps/api-types").ErrorCode`,
  `export type Schemas = typeof import("../../../../packages/api-types/src/index.ts")`,
  `export const load = () => import("../../../../packages/./api-types/src/index.ts")`,
  `export const load = () => import("@roadmaps/api-types?v=1")`,
  "export const load = (rest: string) => import(`@roadmaps/api-types${rest}`)",
]

describe("only src/infrastructure/ may import the API's generated package", () => {
  it("is tried in every folder under src/ but infrastructure/", () => {
    const folders = readdirSync(join(EDITOR, "src"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `src/${entry.name}`)
      .filter(
        (folder) =>
          folder !== "src/infrastructure" && !WITHOUT_TYPESCRIPT.has(folder),
      )

    for (const folder of folders) {
      expect(
        OUTSIDE.some((path) => path.startsWith(`${folder}/`)),
        `Add a file of ${folder} to OUTSIDE.`,
      ).toBe(true)
    }
  })

  it.each(OUTSIDE)(
    "rejects a static and a deferred import of it in %s",
    async (file) => {
      expect(await reports(STATIC_PROBE, file)).toEqual([
        "no-restricted-imports",
      ])
      expect(await reports(DEFERRED_PROBE, file)).toEqual([EXPRESSION])
    },
  )

  it("rejects every static import spelling outside infrastructure", async () => {
    for (const code of STATIC) {
      expect(await reports(code, REPRESENTATIVE), code).toEqual([
        "no-restricted-imports",
      ])
    }
  })

  it("rejects every deferred import spelling outside infrastructure", async () => {
    for (const code of DEFERRED) {
      expect(await reports(code, REPRESENTATIVE), code).toEqual([EXPRESSION])
    }
  })

  it.each([
    "src/infrastructure/roadmaps-api/api-error.ts",
    "src/infrastructure/roadmaps-api/api-error.test.ts",
  ])("allows static and deferred imports in %s", async (file) => {
    expect(await reports(STATIC_PROBE, file)).toEqual([])
    expect(await reports(DEFERRED_PROBE, file)).toEqual([])
  })

  it("leaves other imports alone", async () => {
    const code = [
      `import { AppError } from "@/lib/errors"`,
      `export const load = () => import("./roadmap-item")`,
      `export type Item = import("./roadmap-item").RoadmapItem`,
      `export const error = AppError`,
    ].join("\n")

    expect(await reports(code, REPRESENTATIVE)).toEqual([])
  })
})
