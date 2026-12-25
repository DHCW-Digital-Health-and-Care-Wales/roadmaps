import { spawnSync } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

/** An ESLint that prints the results its cache holds, adds `RESULT` and exits `STATUS`. */
const ESLINT = `#!/usr/bin/env bash
while [ "$#" -gt 0 ]; do
  if [ "$1" = "--cache-location" ]; then
    echo "reused: $(cat "$2" 2> /dev/null | tr '\\n' ' ')"
    echo "$RESULT" >> "$2"
  fi
  shift
done
exit "\${STATUS:-0}"
`

let repo: string

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "cached-"))
  for (const input of [
    "node_modules/.pnpm/lock.yaml",
    ".prettierrc.json",
    "apps/editor/src/styles/globals.css",
    "packages/design-tokens/tokens.css",
  ]) {
    mkdirSync(dirname(join(repo, input)), { recursive: true })
    writeFileSync(join(repo, input), "")
  }
  for (const directory of ["scripts/lint", ".bin"]) {
    mkdirSync(join(repo, directory), { recursive: true })
  }
  copyFileSync(
    join(import.meta.dirname, "cached.sh"),
    join(repo, "scripts/lint/cached.sh"),
  )
  writeFileSync(join(repo, ".bin/eslint"), ESLINT)
  chmodSync(join(repo, ".bin/eslint"), 0o755)
})

afterEach(() => {
  rmSync(repo, { recursive: true, force: true })
})

/** Runs `cached.sh eslint .`, returning its exit status and the results it reused. */
function run(env: Record<string, string>) {
  const { status, stdout, stderr } = spawnSync(
    join(repo, "scripts/lint/cached.sh"),
    ["eslint", "."],
    {
      cwd: repo,
      encoding: "utf8",
      env: {
        PATH: `${join(repo, ".bin")}:${process.env.PATH ?? ""}`,
        ...env,
      },
    },
  )
  expect(stderr).toBe("")
  return { status, reused: /^reused: (.*?) ?$/m.exec(stdout)?.[1] }
}

describe("cached.sh", () => {
  it("reuses a passing run's results until a dependency changes", () => {
    expect(run({ RESULT: "first" }).reused).toBe("")
    expect(run({ RESULT: "second" }).reused).toBe("first")

    writeFileSync(join(repo, "node_modules/.pnpm/lock.yaml"), "eslint: 2\n")

    expect(run({ RESULT: "third" }).reused).toBe("")
  })

  it("forgets a failing ESLint run, whose errors another file could fix", () => {
    run({ RESULT: "passed" })

    expect(run({ RESULT: "error", STATUS: "1" }).status).toBe(1)

    expect(run({ RESULT: "later" }).reused).toBe("passed")
  })
})
