import { join } from "node:path"

import { ESLint } from "eslint"
import { beforeAll, describe, expect, it } from "vitest"

const EDITOR = join(import.meta.dirname, "..")

const STATIC = "no-restricted-imports"
const E2E_STATIC = "@typescript-eslint/no-restricted-imports"
const EXPRESSION = "layering/no-restricted-import-expressions"
const GLOBALS = "no-restricted-globals"
const ROUTE_TEST = "layering/no-route-test"

/**
 * The editor's own config, running the rules that hold its boundaries. None reads types,
 * and the parser's project service fails when one file is linted again with new text, so
 * it is off.
 */
const eslint = new ESLint({
  cwd: EDITOR,
  ruleFilter: ({ ruleId }) =>
    [STATIC, E2E_STATIC, EXPRESSION, GLOBALS, ROUTE_TEST].includes(ruleId),
  overrideConfig: {
    languageOptions: { parserOptions: { projectService: false } },
  },
})

// Loading the config and its plugins is the one slow step, so it is paid once, apart
// from any case's timeout.
beforeAll(async () => {
  await eslint.calculateConfigForFile("src/domain/roadmap/roadmap.ts")
}, 60_000)

/** The rules (or, for a file no config matches, the message) that report `code`. */
async function reports(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? []).map(
    ({ ruleId, message }) => ruleId ?? message,
  )
}

/** One file of each layer block, and a layer that block forbids (ADR-002). */
const LAYER_BLOCKS = [
  ["src/domain/roadmap/roadmap.ts", "@/features/auth"],
  ["src/infrastructure/google-sheets/probe.ts", "../../features/auth"],
  ["src/features/auth/probe.ts", "../../infrastructure/google-sheets"],
  ["src/components/theme/probe.tsx", "@/features/auth"],
  ["src/i18n/index.ts", "../app/main"],
  ["src/lib/errors.ts", "../domain/roadmap/roadmap"],
] as const

describe("the editor's layering (ADR-002)", () => {
  it.each(LAYER_BLOCKS)(
    "rejects a static import, import() and an import type in %s of %s",
    async (file, layer) => {
      expect(await reports(`export * from "${layer}"`, file)).toEqual([STATIC])
      expect(
        await reports(`export const load = () => import("${layer}")`, file),
      ).toEqual([EXPRESSION])
      expect(
        await reports(`export type Layer = typeof import("${layer}")`, file),
      ).toEqual([EXPRESSION])
    },
  )

  // Spellings the expression rule's own matcher must read.
  it.each([
    "export const load = () => import(`../../infrastructure/google-sheets`)",
    "export const load = (name: string) => import(`../../infrastructure/${name}`)",
    `export type Repository = import("../../infrastructure/google-sheets").GoogleSheetsRoadmapRepository`,
    `export const sheets = require("../../infrastructure/google-sheets")`,
    `export const modules = import.meta.glob("../../infrastructure/**/*.ts")`,
    `export const modules = import.meta.glob(["./*.ts", "../../infrastructure/*.ts"])`,
    `export const load = () => import("cn")`,
  ])("rejects %s from a feature", async (code) => {
    expect(await reports(code, "src/features/auth/probe.ts")).toEqual([
      EXPRESSION,
    ])
  })

  it("leaves a feature's allowed imports alone", async () => {
    const code = [
      `import { AppError } from "@/lib/errors"`,
      `export const load = () => import("../roadmaps/roadmap-repository-context")`,
      `export type Roadmap = import("@/domain/roadmap/roadmap").Roadmap`,
      `export const modules = import.meta.glob("./*.ts")`,
      `export const error = AppError`,
    ].join("\n")

    expect(await reports(code, "src/features/auth/probe.ts")).toEqual([])
  })

  it.each(["js", "jsx", "mjs", "mts", "cts"])(
    "holds the layers in a .%s file",
    async (extension) => {
      const code = [
        `export * from "../../infrastructure/google-sheets"`,
        `export const load = () => import("../../infrastructure/google-sheets")`,
      ].join("\n")

      expect(
        await reports(code, `src/features/auth/probe.${extension}`),
      ).toEqual([STATIC, EXPRESSION])
    },
  )

  it("holds the layers in a .cjs file", async () => {
    const code = `module.exports = require("../../infrastructure/google-sheets")`

    expect(await reports(code, "src/features/auth/probe.cjs")).toEqual([
      EXPRESSION,
    ])
  })
})

describe("the editor's globals", () => {
  it.each([
    ["src/features/auth/probe.ts", `export const answer = fetch("/api")`],
    [
      "src/features/auth/probe.ts",
      "export const request = new XMLHttpRequest()",
    ],
    [
      "src/features/auth/probe.ts",
      `export const answer = window.fetch("/api")`,
    ],
    ["src/features/auth/probe.test.tsx", `export const answer = fetch("/api")`],
    ["src/features/auth/probe.js", `export const answer = fetch("/api")`],
    ["src/infrastructure/roadmaps-api/probe.ts", "export const gis = google"],
    ["src/test/probe.ts", "export const gis = google"],
  ])("rejects in %s: %s", async (file, code) => {
    expect(await reports(code, file)).toEqual([GLOBALS])
  })

  it.each([
    [
      "src/infrastructure/roadmaps-api/probe.ts",
      `export const answer = fetch("/api")`,
    ],
    [
      "src/infrastructure/google-sheets/probe.ts",
      "export const request = new XMLHttpRequest()",
    ],
    [
      "src/infrastructure/google-identity/probe.ts",
      "export const gis = google",
    ],
    ["src/test/msw-server.test.ts", `export const answer = fetch("/api")`],
  ])("allows in %s: %s", async (file, code) => {
    expect(await reports(code, file)).toEqual([])
  })
})

describe("the editor's routes", () => {
  it.each([
    "src/routes/account.test.tsx",
    "src/routes/$tenantSlug/probe.spec.ts",
  ])(
    "rejects a test in %s, since every file there becomes a route",
    async (file) => {
      expect(await reports("export const probe = 1", file)).toEqual([
        ROUTE_TEST,
      ])
    },
  )

  it("leaves a route alone", async () => {
    expect(
      await reports("export const probe = 1", "src/routes/account.tsx"),
    ).toEqual([])
  })
})

describe("the editor's E2E imports", () => {
  const VALUE = `import { test } from "@playwright/test"`
  const SOURCE = `import { en } from "../../src/i18n/locales/en"`

  it.each(["tests/e2e/probe.spec.ts", "tests/e2e/api/probe.spec.ts"])(
    "rejects a value import of @playwright/test in %s",
    async (file) => {
      expect(await reports(VALUE, file)).toEqual([E2E_STATIC])
      expect(
        await reports(
          `export const load = () => import("@playwright/test")`,
          file,
        ),
      ).toEqual([EXPRESSION])
    },
  )

  it.each([
    `import type { Page } from "@playwright/test"`,
    `import { type Page } from "@playwright/test"`,
    `export type Page = import("@playwright/test").Page`,
  ])("allows a spec the type-only %s", async (code) => {
    expect(await reports(code, "tests/e2e/probe.spec.ts")).toEqual([])
  })

  it.each([
    "tests/e2e/fixtures/test.ts",
    "tests/e2e/full-stack/fixtures/test.ts",
    // Nothing faked: the image under test answers every request.
    "tests/e2e/container/csp.spec.ts",
  ])("allows %s Playwright's own test", async (file) => {
    expect(await reports(VALUE, file)).toEqual([])
  })

  it.each([
    ["tests/e2e/probe.spec.ts", SOURCE],
    [
      "tests/e2e/fixtures/probe.ts",
      `import { en } from "../../../src/i18n/locales/en"`,
    ],
    [
      "tests/e2e/container/csp.spec.ts",
      `import { en } from "../../../../editor/src/i18n/locales/en"`,
    ],
    ["tests/e2e/probe.spec.ts", `import { en } from "@/i18n/locales/en"`],
  ])("rejects in %s: %s", async (file, code) => {
    expect(await reports(code, file)).toEqual([E2E_STATIC])
  })

  it("rejects import() of src/ in a spec", async () => {
    const code = `export const load = () => import("../../src/i18n/locales/en")`

    expect(await reports(code, "tests/e2e/probe.spec.ts")).toEqual([EXPRESSION])
  })

  it("leaves a spec's fixture and worktree imports alone", async () => {
    const code = [
      `import { expect, test } from "./fixtures/test"`,
      `import { resolveDevPorts } from "../../../../scripts/worktree/dev-ports.ts"`,
      `export { expect, resolveDevPorts, test }`,
    ].join("\n")

    expect(await reports(code, "tests/e2e/probe.spec.ts")).toEqual([])
  })
})
