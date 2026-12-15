import { readdirSync } from "node:fs"
import { join } from "node:path"

import { ESLint } from "eslint"
import { beforeAll, describe, expect, it } from "vitest"

const EDITOR = join(import.meta.dirname, "..")

const STATIC = "no-restricted-imports"
const E2E_STATIC = "@typescript-eslint/no-restricted-imports"
const EXPRESSION = "layering/no-restricted-import-expressions"
const GLOBALS = "no-restricted-globals"
const ROUTE_TEST = "layering/no-route-test"
const PURE_LAYER_SVELTE = "layering/no-svelte-in-pure-layer"

/**
 * The editor's own config, running the rules that hold its boundaries. None reads types,
 * and the parser's project service fails when one file is linted again with new text, so
 * it is off.
 */
const eslint = new ESLint({
  cwd: EDITOR,
  ruleFilter: ({ ruleId }) =>
    [
      STATIC,
      E2E_STATIC,
      EXPRESSION,
      GLOBALS,
      ROUTE_TEST,
      PURE_LAYER_SVELTE,
    ].includes(ruleId),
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

/** Wrap statements in `<script lang="ts">` when linting a `.svelte` module. */
function moduleCode(code: string, filePath: string): string {
  return filePath.endsWith(".svelte")
    ? `<script lang="ts">\n${code}\n</script>`
    : code
}

/** What reports a static import of `specifier` in `filePath`, then what an `import()`. */
async function importReports(
  specifier: string,
  filePath: string,
): Promise<string[][]> {
  return [
    await reports(
      moduleCode(`export * from "${specifier}"`, filePath),
      filePath,
    ),
    await reports(
      moduleCode(`export const load = () => import("${specifier}")`, filePath),
      filePath,
    ),
  ]
}

/** One file of each layer block, and a layer that block forbids (ADR-002). */
const LAYER_BLOCKS = [
  ["src/domain/roadmap/roadmap.ts", "@/features/auth"],
  ["src/infrastructure/google-sheets/probe.ts", "../../features/auth"],
  ["src/features/auth/probe.ts", "../../infrastructure/google-sheets"],
  ["src/features/auth/probe.svelte.ts", "../../infrastructure/google-sheets"],
  ["src/components/theme/probe.svelte", "@/features/auth"],
  ["src/i18n/index.ts", "../app/main"],
  ["src/lib/errors.ts", "../domain/roadmap/roadmap"],
] as const

describe("the editor's layering (ADR-002)", () => {
  it.each(LAYER_BLOCKS)(
    "rejects a static import and import() in %s of %s",
    async (file, layer) => {
      expect(await importReports(layer, file)).toEqual([[STATIC], [EXPRESSION]])
    },
  )

  // Spellings the expression rule's own matcher must read.
  it.each([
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

  it("holds the layers in a JavaScript file", async () => {
    const code = [
      `export * from "../../infrastructure/google-sheets"`,
      `export const load = () => import("../../infrastructure/google-sheets")`,
    ].join("\n")

    expect(await reports(code, "src/features/auth/probe.js")).toEqual([
      STATIC,
      EXPRESSION,
    ])
  })

  it("holds the layers in a .cjs file", async () => {
    const code = `module.exports = require("../../infrastructure/google-sheets")`

    expect(await reports(code, "src/features/auth/probe.cjs")).toEqual([
      EXPRESSION,
    ])
  })

  it.each([
    "svelte",
    "svelte/reactivity",
    "@sveltejs/kit",
    "@sveltejs/kit/hooks",
    "$app/state",
    "$app/navigation",
    "$app/paths",
    "$app/env",
    "$env/static/public",
    "@tanstack/svelte-query",
    "bits-ui",
    "@lucide/svelte",
    "i18next",
  ])("forbids %s in domain and infrastructure modules", async (pkg) => {
    expect(await importReports(pkg, "src/domain/roadmap/probe.ts")).toEqual([
      [STATIC],
      [EXPRESSION],
    ])
    expect(
      await importReports(pkg, "src/infrastructure/roadmaps-api/probe.ts"),
    ).toEqual([[STATIC], [EXPRESSION]])
  })

  it.each([
    "src/domain/roadmap/probe.svelte",
    "src/domain/roadmap/probe.svelte.ts",
    "src/domain/roadmap/probe.svelte.js",
    "src/domain/roadmap/probe.svelte.mts",
    "src/domain/roadmap/probe.svelte.cts",
    "src/infrastructure/roadmaps-api/probe.svelte",
    "src/infrastructure/roadmaps-api/probe.svelte.ts",
    "src/infrastructure/roadmaps-api/probe.svelte.js",
    "src/infrastructure/roadmaps-api/probe.svelte.mts",
    "src/infrastructure/roadmaps-api/probe.svelte.cts",
  ])(
    "forbids Svelte and rune-only modules in pure layers: %s",
    async (file) => {
      // Even with zero framework imports (e.g. compiler runes alone), `.svelte` / `.svelte.*` is rejected.
      expect(
        await reports(moduleCode("export const count = $state(0)", file), file),
      ).toEqual([PURE_LAYER_SVELTE])
    },
  )

  it.each([
    "src/domain/roadmap/probe.ts",
    "src/infrastructure/roadmaps-api/probe.ts",
    "src/features/auth/probe.svelte.ts",
    "src/components/layout/probe.svelte",
    "src/lib/probe.svelte.ts",
  ])(
    "allows non-pure-layer Svelte modules and pure .ts modules: %s",
    async (file) => {
      expect(
        await reports(moduleCode("export const probe = 1", file), file),
      ).toEqual([])
    },
  )
})

/**
 * Only `src/infrastructure/` may import `@roadmaps/api-types` (ADR-017): every block for
 * the rest of `src/` forbids `apiTypesImport` anew, through both import rules. One file
 * of each folder under `src/` but `infrastructure/`, and one at its root.
 */
const OUTSIDE_INFRASTRUCTURE = [
  "src/app/main.ts",
  "src/components/theme/theme-preference.svelte",
  "src/domain/roadmap/roadmap.ts",
  "src/features/auth/use-session-warning.svelte.ts",
  "src/i18n/index.ts",
  "src/lib/errors.ts",
  "src/routes/index.ts",
  "src/styles/tokens.test.ts",
  "src/test/setup.ts",
  "src/vite-env.d.ts",
]
/** Folders with no TypeScript to lint. */
const WITHOUT_TYPESCRIPT = new Set(["src/assets"])
const API_TYPES = "@roadmaps/api-types"

describe("the API's generated package (ADR-017)", () => {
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
        OUTSIDE_INFRASTRUCTURE.some((path) => path.startsWith(`${folder}/`)),
        `Add a file of ${folder} to OUTSIDE_INFRASTRUCTURE.`,
      ).toBe(true)
    }
  })

  it.each(OUTSIDE_INFRASTRUCTURE)(
    "rejects a static import and import() of it in %s",
    async (file) => {
      expect(await importReports(API_TYPES, file)).toEqual([
        [STATIC],
        [EXPRESSION],
      ])
    },
  )

  // Spellings of apiTypesImport's own pattern: a subpath, a path into the package's
  // folder, and Vite's queries and fragments, which name the same module.
  it.each([
    `${API_TYPES}/src/generated/zod.gen.ts`,
    "../../../../packages/./api-types/src/index.ts",
    `${API_TYPES}?raw`,
    "../../../../packages/api-types#fragment",
  ])("rejects a static import and import() of %s", async (specifier) => {
    expect(
      await importReports(specifier, "src/domain/roadmap/roadmap.ts"),
    ).toEqual([[STATIC], [EXPRESSION]])
  })

  // Types too: the pattern allows no type import, so the domain never speaks the wire.
  it.each([
    [`import type { ErrorCode } from "${API_TYPES}"`, STATIC],
    [`export type Code = import("${API_TYPES}").ErrorCode`, EXPRESSION],
    [
      "export const load = (rest: string) => import(`@roadmaps/api-types${rest}`)",
      EXPRESSION,
    ],
  ])("rejects %s", async (code, rule) => {
    expect(await reports(code, "src/domain/roadmap/roadmap.ts")).toEqual([rule])
  })

  it("allows a static import and import() of it in infrastructure", async () => {
    expect(
      await importReports(
        API_TYPES,
        "src/infrastructure/roadmaps-api/api-error.ts",
      ),
    ).toEqual([[], []])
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
    ["src/features/auth/probe.ts", "export const gis = google"],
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
    "src/routes/account.test.svelte",
    "src/routes/[tenantSlug]/probe.spec.ts",
  ])(
    "rejects a test in %s, since src/routes/ is reserved for SvelteKit routes",
    async (file) => {
      expect(
        await reports(moduleCode("export const probe = 1", file), file),
      ).toEqual([ROUTE_TEST])
    },
  )

  it("leaves a route alone", async () => {
    expect(
      await reports("export const probe = 1", "src/routes/account.ts"),
    ).toEqual([])
  })
})

describe("the editor's E2E imports", () => {
  const VALUE = `import { test } from "@playwright/test"`
  const SOURCE = `import { en } from "../../src/i18n/locales/en"`

  it("rejects a value import of @playwright/test in a spec", async () => {
    const file = "tests/e2e/probe.spec.ts"

    expect(await reports(VALUE, file)).toEqual([E2E_STATIC])
    expect(
      await reports(
        `export const load = () => import("@playwright/test")`,
        file,
      ),
    ).toEqual([EXPRESSION])
  })

  it.each([
    `import type { Page } from "@playwright/test"`,
    `export type Page = import("@playwright/test").Page`,
  ])("allows a spec the type-only %s", async (code) => {
    expect(await reports(code, "tests/e2e/probe.spec.ts")).toEqual([])
  })

  it.each([
    "tests/e2e/fixtures/test.ts",
    // Nothing faked: the image under test answers every request.
    "tests/e2e/container/csp.spec.ts",
  ])("allows %s Playwright's own test", async (file) => {
    expect(await reports(VALUE, file)).toEqual([])
  })

  it.each(["./test", "./test.ts"])(
    "rejects expect from %s in a fixture, which would load the Sheets fakes",
    async (specifier) => {
      expect(
        await reports(
          `import { connect, expect } from "${specifier}"`,
          "tests/e2e/fixtures/probe.ts",
        ),
      ).toEqual([E2E_STATIC])
    },
  )

  it("allows a fixture connect from ./test and expect from Playwright", async () => {
    const code = [
      `import { expect } from "@playwright/test"`,
      `import { connect } from "./test"`,
      `export { connect, expect }`,
    ].join("\n")

    expect(await reports(code, "tests/e2e/fixtures/probe.ts")).toEqual([])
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
