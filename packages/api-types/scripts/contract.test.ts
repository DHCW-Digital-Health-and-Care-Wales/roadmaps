import { spawnSync } from "node:child_process"
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  check,
  CONTRACTS,
  differences,
  DOCUMENT,
  generate,
  GENERATED,
  PUBLIC_DOCUMENT,
  PUBLIC_GENERATED,
} from "./contract.ts"

let scratch: string
/** A copy of the committed generated directory, for a test to change. */
let committed: string

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "api-types-test-"))
  committed = join(scratch, "committed")
  cpSync(GENERATED, committed, { recursive: true })
})

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true })
})

describe("differences", () => {
  it.each([
    [
      "a file the generator does not write",
      () => {
        mkdirSync(join(committed, "client"))
        writeFileSync(join(committed, "client", "sdk.gen.ts"), "")
      },
      ["not generated: client/sdk.gen.ts"],
    ],
    [
      "a changed file",
      () => {
        appendFileSync(join(committed, "zod.gen.ts"), "// by hand\n")
      },
      ["changed: zod.gen.ts"],
    ],
    [
      "a removed file",
      () => {
        rmSync(join(committed, "types.gen.ts"))
      },
      ["missing: types.gen.ts"],
    ],
    [
      "a missing directory",
      () => {
        rmSync(committed, { recursive: true })
      },
      ["missing: index.ts", "missing: types.gen.ts", "missing: zod.gen.ts"],
    ],
  ])("reports %s", (_name, change, drift) => {
    change()

    expect(differences(committed, GENERATED)).toEqual(drift)
  })
})

describe("the generated package's drift check", () => {
  it.each(CONTRACTS)(
    "passes the committed $generated",
    async ({ generated, document }) => {
      expect(await check(generated, document)).toEqual([])
    },
  )

  it("fails a document the committed directory was not generated from", async () => {
    const document = join(scratch, "openapi.json")
    const source = readFileSync(DOCUMENT, "utf8")
    expect(source).toContain('"server.internal_error"')
    writeFileSync(
      document,
      source.replace('"server.internal_error"', '"planted.code"'),
    )

    expect(await check(committed, document)).toEqual([
      "changed: types.gen.ts",
      "changed: zod.gen.ts",
    ])
  })

  it.each([
    ["that is not there", undefined],
    ["it cannot parse", "{ not json"],
  ])("rejects, writing nothing, for a document %s", async (_name, source) => {
    const document = join(scratch, "openapi.json")
    if (source !== undefined) writeFileSync(document, source)
    const output = join(scratch, "output")

    await expect(generate(output, document)).rejects.toThrow()
    expect(existsSync(output)).toBe(false)
  })

  /** Runs the check as `pnpm api-types:check` does, on `args`' directory if given. */
  function run(...args: string[]) {
    return spawnSync(process.execPath, ["scripts/check.ts", ...args], {
      cwd: join(import.meta.dirname, ".."),
      encoding: "utf8",
    })
  }

  it("exits 1 on drift, naming the file and the command that mends it", () => {
    rmSync(join(committed, "zod.gen.ts"))

    const result = run(committed)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain("missing: zod.gen.ts")
    expect(result.stderr).toContain("pnpm api:contract")
  })

  it("exits 1 on the public contract's drift, naming its document", () => {
    const publicCommitted = join(scratch, "public")
    cpSync(PUBLIC_GENERATED, publicCommitted, { recursive: true })
    appendFileSync(join(publicCommitted, "types.gen.ts"), "// by hand\n")

    const result = run(publicCommitted, PUBLIC_DOCUMENT)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain("changed: types.gen.ts")
    expect(result.stderr).toContain("openapi-public.json")
  })
})

describe("the public contract beside the editor's", () => {
  /** Each document's schemas, by name. */
  function schemas(path: string): Record<string, unknown> {
    const document = JSON.parse(readFileSync(path, "utf8")) as {
      components: { schemas: Record<string, unknown> }
    }
    return document.components.schemas
  }

  it("names no schema the editor's defines otherwise", () => {
    const editor = schemas(DOCUMENT)
    const shared = Object.entries(schemas(PUBLIC_DOCUMENT)).filter(
      ([name]) => name in editor,
    )

    expect(shared.map(([name]) => name).sort()).toEqual([
      "ErrorCode",
      "ErrorResponse",
      "LocalisedTextResponse",
      "RoadmapItemPlacement",
    ])
    for (const [name, schema] of shared) {
      expect(schema, name).toEqual(editor[name])
    }
  })
})
