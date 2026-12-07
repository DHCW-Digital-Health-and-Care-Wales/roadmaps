import { execFileSync, spawnSync } from "node:child_process"
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { parse, stringify } from "yaml"

/**
 * `pnpm install` installs the Git hooks (lefthook.yml) through the root package's
 * postinstall, which runs on every install that builds node_modules. lefthook's own
 * install script runs only the first time the package is built on a machine: pnpm
 * restores it from its store after that, so a later clone got no hooks (DEF-028).
 * It also runs lefthook over a scratch repository to show which pre-commit jobs a
 * staged file starts, by lefthook.yml's own globs.
 * The test runs the root's postinstall against a scratch repository.
 */
const ROOT = join(import.meta.dirname, "..")
const HOOKS = ["pre-commit", "pre-push"]

/**
 * The developer's own Git config left out: a global core.hooksPath, which lefthook
 * declines to install into, would fail the test with nothing wrong in the repository.
 */
const ENV: NodeJS.ProcessEnv = {
  ...process.env,
  CI: undefined,
  LEFTHOOK: undefined,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
}

interface RootPackage {
  scripts: Record<string, string | undefined>
}

let scratch: string

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "git-hooks-"))
  execFileSync("git", ["init", "-q"], { cwd: scratch, env: ENV })
  copyFileSync(join(ROOT, "lefthook.yml"), join(scratch, "lefthook.yml"))
})

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true })
})

/** Runs the root's postinstall as pnpm does, for an install started in `scratch`. */
function postinstall(env: NodeJS.ProcessEnv): string[] {
  const { scripts } = JSON.parse(
    readFileSync(join(ROOT, "package.json"), "utf8"),
  ) as RootPackage
  const script = scripts.postinstall
  expect(
    script,
    "the root package.json needs a postinstall script",
  ).toBeDefined()

  const result = spawnSync("sh", ["-c", script ?? ""], {
    cwd: ROOT,
    env: { ...env, INIT_CWD: scratch },
    encoding: "utf8",
  })
  expect(result.status, result.stderr).toBe(0)
  return HOOKS.filter((hook) =>
    existsSync(join(scratch, ".git", "hooks", hook)),
  )
}

describe("the root package's postinstall", () => {
  it("installs the commit and push hooks", () => {
    expect(postinstall(ENV)).toEqual(HOOKS)
  })

  it("installs none in CI", () => {
    expect(postinstall({ ...ENV, CI: "true" })).toEqual([])
  })
})

/**
 * Which pre-commit jobs lefthook runs for a staged file, by lefthook.yml's own globs,
 * roots and excludes: the real lefthook over `scratch`, each job's command swapped for
 * one that records its name.
 */
function preCommitJobsFor(file: string): string[] {
  const config = parse(readFileSync(join(ROOT, "lefthook.yml"), "utf8")) as {
    "pre-commit": { piped?: boolean; jobs: Record<string, unknown>[] }
  }
  const log = join(scratch, "jobs.log")
  config["pre-commit"].jobs = config["pre-commit"].jobs.map((job) => ({
    ...job,
    run: `echo '${String(job.name)}' >> '${log}'`,
    stage_fixed: false,
  }))
  writeFileSync(
    join(scratch, "lefthook.yml"),
    stringify({ "pre-commit": config["pre-commit"] }),
  )
  mkdirSync(join(scratch, dirname(file)), { recursive: true })
  writeFileSync(join(scratch, file), "\n")
  execFileSync("git", ["add", file], { cwd: scratch, env: ENV })
  execFileSync(
    join(ROOT, "node_modules", ".bin", "lefthook"),
    ["run", "pre-commit", "--no-auto-install"],
    { cwd: scratch, env: ENV, stdio: "ignore" },
  )
  return existsSync(log)
    ? readFileSync(log, "utf8").trim().split("\n").sort()
    : []
}

describe("lefthook.yml's pre-commit jobs", () => {
  it.each([
    [
      "scripts/container/http_checks.py",
      ["prettier", "ruff (scripts and infra)"],
    ],
    [
      "infra/tests/test_x.py",
      ["prettier", "public identifiers", "ruff (scripts and infra)"],
    ],
    [
      "apps/api/src/roadmaps_api/x.py",
      [
        "import contracts (api)",
        "permissions (api)",
        "prettier",
        "ruff (api)",
        "transactions (api)",
      ],
    ],
    [
      "docs/operations/google-cloud-hosting.md",
      ["prettier", "public identifiers"],
    ],
    ["scripts/ci/x.sh", ["prettier", "shellcheck"]],
    [".agents/skills/x/scripts/x.mjs", ["eslint (root)", "prettier"]],
    ["apps/editor/src/x.mjs", ["eslint (editor)", "prettier"]],
  ])("runs on a staged %s: %j", (file, jobs) => {
    expect(preCommitJobsFor(file)).toEqual(jobs)
  })
})
