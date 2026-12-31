import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"

import { afterEach, beforeEach, expect, it } from "vitest"

/**
 * `pnpm editor:test:focused` would pass without a word if it lost the React Compiler
 * guard, or if a mistyped path or a `-t` left one half with nothing to run. This runs its
 * script as pnpm does, over a `vitest` that logs its arguments and fails on `FAIL`'s.
 */
const EDITOR = join(import.meta.dirname, "..", "apps", "editor")
const { scripts } = JSON.parse(
  readFileSync(join(EDITOR, "package.json"), "utf8"),
) as { scripts: Record<string, string> }
const GUARD = "run build/react-compiler-coverage.test.ts"
const TARGETED = "run src/lib/a.test.ts -t sorts"

let bin: string

beforeEach(() => {
  bin = mkdtempSync(join(tmpdir(), "focused-"))
  writeFileSync(
    join(bin, "vitest"),
    '#!/bin/sh\necho "$*"\n[ "$*" != "$FAIL" ]\n',
    { mode: 0o755 },
  )
})

afterEach(() => {
  rmSync(bin, { recursive: true, force: true })
})

it.each([
  ["passes when both do", "", [GUARD, TARGETED], 0],
  ["fails on a React Compiler bailout", GUARD, [GUARD], 1],
  [
    "fails when the tests named do, or match no file",
    TARGETED,
    [GUARD, TARGETED],
    1,
  ],
])(
  "runs the React Compiler guard whole beside the tests named, and %s",
  (_case, fail, expected, status) => {
    const run = spawnSync(
      "sh",
      ["-c", `${scripts["test:focused"] ?? ""} src/lib/a.test.ts -t sorts`],
      {
        cwd: EDITOR,
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
          FAIL: fail,
        },
      },
    )

    expect(run.stdout.trim().split("\n")).toEqual(expected)
    expect(run.status, run.stderr).toBe(status)
  },
)
