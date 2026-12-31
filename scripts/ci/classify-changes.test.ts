import { spawnSync } from "node:child_process"
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

/** Runs the classifier as ci.yml's changes job does, with the changed paths on stdin. */
const SCRIPT = join(import.meta.dirname, "classify-changes.sh")

/** The run's environment, without the caller's base or, from a hook, its `GIT_*`. */
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => !name.startsWith("GIT_") && name !== "CHANGES_BASE",
  ),
)

/** Each of the classifier's outputs, in the order it prints them. */
const NAMES = [
  "editor",
  "site",
  "api",
  "full-stack",
  "site-api",
  "image-deps",
  "infra",
  "plays",
] as const
type Name = (typeof NAMES)[number]

/** What the classifier prints when the named outputs are true and the rest false. */
function outputs(...marked: Name[]): string {
  return NAMES.map((name) => `${name}=${String(marked.includes(name))}\n`).join(
    "",
  )
}

const EVERYTHING = outputs(...NAMES)
/** Each app's jobs, with the full-stack E2E and API-built site's check they bring. */
const EDITOR: Name[] = ["editor", "full-stack"]
const SITE: Name[] = ["site", "site-api"]
const API: Name[] = ["api", "full-stack", "site-api"]
const APPS: Name[] = [...EDITOR, ...SITE, ...API]

function classify(...paths: string[]): string {
  return run([], paths)
}

function run(args: string[], paths: string[]): string {
  const result = spawnSync(SCRIPT, args, {
    input: paths.map((path) => `${path}\n`).join(""),
    encoding: "utf8",
    env: ENV,
  })
  expect(result.stderr).toBe("")
  expect(result.status).toBe(0)
  return result.stdout
}

describe("classify-changes.sh", () => {
  it.each([
    ["documentation", ["docs/adr/ADR-016.md", "docs/backlog/README.md"]],
    [
      "Markdown anywhere",
      [
        "README.md",
        "apps/editor/AGENTS.md",
        "apps/public-site/README.md",
        "apps/typescript-react-conventions.md",
        "fixtures/sheets/README.md",
        "packages/design-tokens/README.md",
      ],
    ],
    [
      "the skills, their scripts included",
      [
        ".agents/skills/merge-it/agents/openai.yaml",
        ".agents/skills/x/scripts/review.mjs",
      ],
    ],
    [
      "the Claude configuration",
      [".claude/settings.json", ".claude/hooks/session-start.sh"],
    ],
    [
      "the root package's tests and their fixtures",
      ["build/ci-workflow.test.ts", "build/fixtures/a.json"],
    ],
    [
      "what only the dependency audit reads",
      [
        "osv-scanner.toml",
        "scripts/ci/osv-scan.sh",
        "scripts/ci/report-advisories.sh",
      ],
    ],
    ["Dependabot's configuration", [".github/dependabot.yml"]],
    [
      "the scripts' tests",
      [
        "scripts/ci/classify-changes.test.ts",
        "scripts/lint/cached.test.ts",
        "scripts/worktree/dev-ports.test.ts",
      ],
    ],
    [
      "what only the Repository job runs",
      [
        "scripts/ci/actionlint.sh",
        "scripts/ci/shellcheck.sh",
        ".prettierignore",
        ".prettierrc.json",
        "eslint.config.ts",
        "knip.jsonc",
        "lefthook.yml",
        "ruff.toml",
      ],
    ],
    [
      "what only a developer's machine runs",
      [
        "scripts/ci/verify-gate.sh",
        "scripts/deps/sync-pins.ts",
        "scripts/worktree/worktree.sh",
        "t3.json",
      ],
    ],
    [
      "the duplicate-code config and baseline",
      [".jscpd.json", ".jscpd-baseline.json"],
    ],
    ["no files", []],
  ])("skips every app's jobs for %s", (_case, paths) => {
    expect(classify(...paths)).toBe(outputs())
  })

  // Each path alone, as another's outputs would hide one it fails to mark.
  it.each(
    (
      [
        [
          ["plays"],
          [
            "scripts/agent/preflight.sh",
            "scripts/agent/lib/scratch.sh",
            "scripts/agent/preflight.test.ts",
            "scripts/agent/README.md",
            "build/markdown-helpers.ts",
            "vitest.config.ts",
          ],
        ],
        [
          EDITOR,
          [
            "apps/editor/src/main.tsx",
            "apps/editor/tests/e2e/a-snapshots/b.yml",
          ],
        ],
        [
          SITE,
          [
            "apps/public-site/src/main.tsx",
            "apps/public-site/e2e/__snapshots__/structure.spec.ts/a.aria.yml",
          ],
        ],
        [
          API,
          [
            "apps/api/src/roadmaps_api/app.py",
            "apps/api/compose.yaml",
            "apps/api/db/Dockerfile",
          ],
        ],
        [
          [...EDITOR, ...SITE],
          ["scripts/worktree/dev-ports.ts", "scripts/lint/cached.sh"],
        ],
        [
          [...EDITOR, ...API],
          [
            "fixtures/list-names/vectors.json",
            "fixtures/roadmap-merge/vectors.json",
            "fixtures/short-names/vectors.json",
          ],
        ],
        [[...EDITOR, ...SITE, "plays"], ["tsconfig.json"]],
        [[...SITE, ...API], ["apps/public-site/src/lib/types.ts"]],
        [
          APPS,
          [
            "packages/api-types/src/generated/zod.gen.ts",
            "packages/api-types/src/public/generated/zod.gen.ts",
            "apps/public-site/scripts/sheet-lists.ts",
            "fixtures/sheets/ProductA.csv",
          ],
        ],
        [
          ["infra"],
          [
            "infra/envs/dev/service.tf",
            "infra/.tflint.hcl",
            "infra/cloudbuild/deploy-dev.yaml",
            "infra/envs/dev/README.md",
            "docs/operations/google-cloud-hosting.md",
          ],
        ],
        [
          [...API, "infra"],
          [
            "infra/envs/dev/containers/roadmaps.json",
            "infra/envs/dev/containers/roadmaps-public.json",
          ],
        ],
        [
          ["full-stack"],
          [
            "scripts/container/dev-containers.sh",
            "scripts/container/http_checks.py",
            "scripts/container/image-verify.sh",
            "scripts/container/verify-dev-stack.sh",
            "scripts/container/verify-image.sh",
          ],
        ],
        [["full-stack", "infra"], ["scripts/container/dev_stack_checks.py"]],
        [
          ["full-stack", "image-deps"],
          ["scripts/container/trivy-scan.sh", ".trivyignore.yaml"],
        ],
        [["full-stack", "image-deps", "infra"], ["scripts/ci/pinned-tools.sh"]],
        [["site-api"], ["scripts/ci/deploy-install-check.sh"]],
        [[...EDITOR, "image-deps", "plays"], ["apps/editor/package.json"]],
        [
          [...API, "image-deps"],
          [
            "apps/api/uv.lock",
            "apps/api/.python-version",
            "apps/api/dev-tools.Dockerfile",
            "apps/api/dev-tools.Dockerfile.dockerignore",
          ],
        ],
        [[...API, "image-deps", "infra"], ["apps/api/pyproject.toml"]],
        [[...APPS, "image-deps", "plays"], ["packages/api-types/package.json"]],
      ] satisfies [Name[], string[]][]
    ).flatMap(([marked, paths]) => paths.map((path) => ({ path, marked }))),
  )("runs only the jobs that read $path", ({ path, marked }) => {
    expect(classify(path)).toBe(outputs(...marked))
  })

  it("runs the jobs of every path it is given", () => {
    expect(
      classify(
        "apps/editor/src/main.tsx",
        "apps/public-site/src/main.tsx",
        "apps/api/src/roadmaps_api/app.py",
      ),
    ).toBe(outputs(...APPS))
  })

  it.each([
    ["the lockfile", ["pnpm-lock.yaml"]],
    ["the shared stylesheet", ["packages/design-tokens/tokens.css"]],
    ["the token generator", ["packages/design-tokens/generate.ts"]],
    ["the token manifest", ["packages/design-tokens/package.json"]],
    ["any other package", ["packages/other/src/index.ts"]],
    ["a package whose name starts as api-types", ["packages/api-types-x/a.ts"]],
    ["the pnpm workspace", ["pnpm-workspace.yaml"]],
    ["the Node version", [".nvmrc"]],
    ["the root manifest, given no base to compare it with", ["package.json"]],
    ["a workflow", [".github/workflows/ci.yml"]],
    [
      "a file whose name starts as dependabot.yml",
      [".github/dependabot.yml.bak"],
    ],
    ["the classifier itself", ["scripts/ci/classify-changes.sh"]],
    ["a CI script it does not name", ["scripts/ci/other.sh"]],
    ["a container script it does not name", ["scripts/container/other.sh"]],
    ["a worktree script it does not name", ["scripts/worktree/other.ts"]],
    ["a script directory it does not name", ["scripts/other/a.ts"]],
    ["the production image's build", ["Dockerfile"]],
    ["the production image's build context", [".dockerignore"]],
    ["the shared ESLint rules", ["eslint.base.ts"]],
    ["the shared TypeScript configuration", ["tsconfig.base.json"]],
    ["a fixture whose readers it does not name", ["fixtures/other/a.json"]],
    [
      "a fixture directory whose name starts as sheets",
      ["fixtures/sheets-old/a.csv"],
    ],
    ["a file directly under apps/", ["apps/editor"]],
    ["a directory under apps/ that is no app", ["apps/new-app/src/index.ts"]],
    ["a directory whose name starts as build", ["build-tools/a.ts"]],
    ["a directory whose name starts as .agents", [".agents-old/a.ts"]],
    ["a directory whose name starts as .claude", [".claudex/a.ts"]],
    ["a directory whose name starts as scripts/agent", ["scripts/agents/a.sh"]],
    ["a file whose name starts as .jscpd", [".jscpd-other.json"]],
    ["one code file among documentation", ["docs/a.md", "eslint.base.ts"]],
  ])(
    "runs every app's jobs, the images' scan and the infrastructure's checks for %s",
    (_case, paths) => {
      expect(classify(...paths)).toBe(EVERYTHING)
    },
  )

  it("reads a last path with no newline after it", () => {
    const result = spawnSync(SCRIPT, {
      input: "docs/a.md\napps/public-site/src/main.tsx",
      encoding: "utf8",
      env: ENV,
    })
    expect(result.stdout).toBe(outputs("site", "site-api"))
  })

  it("runs every job with --all, whatever the paths", () => {
    expect(run(["--all"], ["docs/a.md"])).toBe(EVERYTHING)
  })

  it.each([
    ["refs, as git diff takes", ["origin/main", "HEAD"]],
    ["an option it lacks", ["--base"]],
    ["an empty argument", [""]],
    ["anything after --all", ["--all", "HEAD"]],
  ])("refuses %s at once, printing no output", (_case, args) => {
    const result = spawnSync(SCRIPT, args, {
      input: "docs/a.md\n",
      encoding: "utf8",
      env: ENV,
    })
    expect(result.status).toBe(2)
    expect(result.stdout).toBe("")
    expect(result.stderr).toMatch(/^usage: .*\n$/)
  })
})

/** Compared in a scratch repository, whose first commit holds the base's manifest. */
describe("classify-changes.sh, for the root package.json", () => {
  const BASE = {
    scripts: { "api:seed": "a", "site:test": "a" },
    devDependencies: { vitest: "1" },
  }
  let repo: string

  function git(...args: string[]): void {
    const identity = ["-c", "user.name=t", "-c", "user.email=t@example.test"]
    const result = spawnSync(
      "git",
      [...identity, "-c", "commit.gpgsign=false", ...args],
      { cwd: repo, encoding: "utf8", env: ENV },
    )
    expect(result.status, result.stderr).toBe(0)
  }

  function compare(manifest: string, base = "HEAD", ...others: string[]) {
    writeFileSync(join(repo, "package.json"), manifest)
    const result = spawnSync(join(repo, "scripts/ci/classify-changes.sh"), {
      input: ["package.json", ...others].join("\n"),
      encoding: "utf8",
      env: { ...ENV, CHANGES_BASE: base },
    })
    expect(result.status, result.stderr).toBe(0)
    return result.stdout
  }

  const withScripts = (scripts: Record<string, unknown>): string =>
    JSON.stringify({ ...BASE, scripts: { ...BASE.scripts, ...scripts } })

  beforeAll(() => {
    repo = mkdtempSync(join(tmpdir(), "classify-changes-"))
    mkdirSync(join(repo, "scripts/ci"), { recursive: true })
    copyFileSync(SCRIPT, join(repo, "scripts/ci/classify-changes.sh"))
    writeFileSync(join(repo, "package.json"), JSON.stringify(BASE))
    git("init", "-q")
    git("add", "-A")
    git("commit", "-q", "-m", "base")
  })

  afterAll(() => {
    rmSync(repo, { recursive: true, force: true })
  })

  // Each test writes its own manifest, one of them as a link.
  beforeEach(() => {
    rmSync(join(repo, "package.json"), { force: true })
  })

  it.each([
    ["the editor's", withScripts({ "editor:lint": "b" }), EDITOR],
    ["the public site's", withScripts({ "site:test": "b" }), SITE],
    ["the API's", withScripts({ "api:other": "b" }), API],
    [
      "both the public site's and the API's",
      withScripts({ "site:test": "b", "api:seed": "b" }),
      [...SITE, ...API],
    ],
    [
      "the API's, one removed",
      JSON.stringify({ ...BASE, scripts: { "site:test": "a" } }),
      API,
    ],
  ])(
    "runs only its app's jobs for a script of %s",
    (_case, manifest, marked) => {
      expect(compare(manifest)).toBe(outputs(...marked))
    },
  )

  it.each([
    ["a script of no app", withScripts({ "api-types:check": "b" })],
    [
      "an install script beside an app's",
      withScripts({ "api:seed": "b", postinstall: "b" }),
    ],
    [
      "a dependency beside an app's script",
      JSON.stringify({
        scripts: { ...BASE.scripts, "api:seed": "b" },
        devDependencies: { vitest: "2" },
      }),
    ],
    [
      "a null script beside an app's",
      withScripts({ "api:seed": "b", postinstall: null }),
    ],
    ["an app's script that is no string", withScripts({ "api:seed": 1 })],
    ["scripts that are no object", JSON.stringify({ ...BASE, scripts: null })],
    ["only its layout", JSON.stringify(BASE, null, 2)],
    ["a manifest that is no JSON", "{"],
  ])("runs every job for %s", (_case, manifest) => {
    expect(compare(manifest)).toBe(EVERYTHING)
  })

  it.each([
    ["a base Git does not know", "no-such-ref"],
    ["an empty base", ""],
  ])("runs every job given %s", (_case, base) => {
    expect(compare(withScripts({ "api:seed": "b" }), base)).toBe(EVERYTHING)
  })

  it("runs every job for a manifest replaced by a link to one that differs in an app's script", () => {
    symlinkSync("other.json", join(repo, "package.json"))
    // Written through the link, to other.json.
    expect(compare(withScripts({ "api:seed": "b" }))).toBe(EVERYTHING)
  })

  it("still runs every job for another path beside an app's script", () => {
    expect(
      compare(withScripts({ "api:seed": "b" }), "HEAD", "pnpm-lock.yaml"),
    ).toBe(EVERYTHING)
  })
})
