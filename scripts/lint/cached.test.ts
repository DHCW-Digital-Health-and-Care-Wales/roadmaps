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
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

/**
 * A linter that prints its arguments, then the results its cache already holds, adds
 * `RESULT` to them and exits with `STATUS`.
 */
const TOOL = `#!/usr/bin/env bash
echo "args: $*"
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
  for (const directory of ["scripts/lint", ".bin", "node_modules"]) {
    mkdirSync(join(repo, directory), { recursive: true })
  }
  copyFileSync(
    join(import.meta.dirname, "cached.sh"),
    join(repo, "scripts/lint/cached.sh"),
  )
  for (const tool of ["eslint", "prettier"]) {
    writeFileSync(join(repo, ".bin", tool), TOOL)
    chmodSync(join(repo, ".bin", tool), 0o755)
  }
  writeFileSync(join(repo, "pnpm-lock.yaml"), "eslint: 1\n")
  writeFileSync(join(repo, ".prettierrc.json"), "{}\n")
})

afterEach(() => {
  rmSync(repo, { recursive: true, force: true })
})

/** Runs `cached.sh <tool> .`, returning its exit status and the results it reused. */
function run(tool: string, env: Record<string, string>) {
  const { status, stdout, stderr } = spawnSync(
    join(repo, "scripts/lint/cached.sh"),
    [tool, "."],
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
  return { status, stdout, reused: /^reused: (.*?) ?$/m.exec(stdout)?.[1] }
}

describe("cached.sh", () => {
  it("reuses a passing run's results until a dependency changes", () => {
    expect(run("eslint", { RESULT: "first" }).reused).toBe("")
    expect(run("eslint", { RESULT: "second" }).reused).toBe("first")

    writeFileSync(join(repo, "pnpm-lock.yaml"), "eslint: 2\n")

    expect(run("eslint", { RESULT: "third" }).reused).toBe("")
  })

  it("forgets a failing ESLint run, whose errors another file could fix", () => {
    run("eslint", { RESULT: "passed" })

    expect(run("eslint", { RESULT: "error", STATUS: "1" }).status).toBe(1)

    expect(run("eslint", { RESULT: "later" }).reused).toBe("passed")
  })

  it("keeps a failing Prettier run, which caches only formatted files", () => {
    expect(run("prettier", { RESULT: "formatted", STATUS: "1" }).status).toBe(1)

    expect(run("prettier", { RESULT: "later" }).reused).toBe("formatted")
  })

  it("checks every file in CI", () => {
    run("eslint", { RESULT: "local" })

    expect(run("eslint", { CI: "true", RESULT: "ci" }).stdout).toBe("args: .\n")
  })
})
