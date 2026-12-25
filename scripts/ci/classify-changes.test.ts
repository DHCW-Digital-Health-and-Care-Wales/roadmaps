import { spawnSync } from "node:child_process"
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

/** Runs the classifier as ci.yml's changes job does, with the changed paths on stdin. */
const SCRIPT = join(import.meta.dirname, "classify-changes.sh")

/** The run's environment, without the caller's base or, from a hook, its `GIT_*`. */
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => !name.startsWith("GIT_") && name !== "CHANGES_BASE",
  ),
)

/**
 * The classifier's outputs: one per app, then the full-stack E2E's, which runs the editor
 * against the API (CHO-061 D5), then the API-built public site's check, whenever the
 * public site or the API runs (STY-158 S4), then whether the images' Trivy scan runs
 * (CHO-070 S4), then whether the Infrastructure job runs (STY-125 S2), the last two false
 * unless given.
 */
function outputs(
  editor: boolean,
  site: boolean,
  api: boolean,
  fullStack: boolean,
  imageDeps = false,
  infra = false,
  siteApi = site || api,
): string {
  return (
    `editor=${String(editor)}\nsite=${String(site)}\napi=${String(api)}\n` +
    `full-stack=${String(fullStack)}\nsite-api=${String(siteApi)}\n` +
    `image-deps=${String(imageDeps)}\ninfra=${String(infra)}\n`
  )
}

const EVERYTHING = outputs(true, true, true, true, true, true)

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
        ".agents/skills/consult-opus/agents/openai.yaml",
        ".agents/skills/ux-prototypes/scripts/review.mjs",
      ],
    ],
    [
      "the Claude configuration",
      [".claude/settings.json", ".claude/hooks/session-start.sh"],
    ],
    [
      "the agent scripts, their library and tests included",
      [
        "scripts/agent/preflight.sh",
        "scripts/agent/lib/scratch.sh",
        "scripts/agent/preflight.test.ts",
      ],
    ],
    [
      "the root package's tests and their fixtures",
      ["build/ci-workflow.test.ts", "build/fixtures/a.json"],
    ],
    ["the dependency audit's accepted findings", ["osv-scanner.toml"]],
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
        "knip.jsonc",
        "lefthook.yml",
        "ruff.toml",
      ],
    ],
    [
      "what only a developer's machine runs",
      ["scripts/ci/verify-gate.sh", "scripts/worktree/worktree.sh", "t3.json"],
    ],
    [
      "the duplicate-code config and baseline",
      [".jscpd.json", ".jscpd-baseline.json"],
    ],
    ["no files", []],
  ])("skips every app's jobs for %s", (_case, paths) => {
    expect(classify(...paths)).toBe(outputs(false, false, false, false))
  })

  it.each([
    ["the editor's code", ["apps/editor/src/main.tsx"]],
    ["the editor's E2E snapshots", ["apps/editor/tests/e2e/a-snapshots/b.yml"]],
  ])(
    "runs only the editor's jobs and the full-stack E2E for %s",
    (_case, paths) => {
      expect(classify(...paths)).toBe(outputs(true, false, false, true))
    },
  )

  it.each([
    ["the public site's code", ["apps/public-site/src/main.tsx"]],
    [
      "the public site's ARIA snapshots",
      ["apps/public-site/e2e/__snapshots__/structure.spec.ts/a.aria.yml"],
    ],
  ])("runs only the public site's jobs for %s", (_case, paths) => {
    expect(classify(...paths)).toBe(outputs(false, true, false, false))
  })

  it.each([
    ["the API's code", ["apps/api/src/roadmaps_api/app.py"]],
    [
      "the API's Compose file and database image",
      ["apps/api/compose.yaml", "apps/api/db/Dockerfile"],
    ],
  ])(
    "runs only the API's jobs and the full-stack E2E for %s",
    (_case, paths) => {
      expect(classify(...paths)).toBe(outputs(false, false, true, true))
    },
  )

  it.each([
    ["the list names' shared cases", ["fixtures/list-names/vectors.json"]],
    [
      "the roadmap merge's shared cases",
      ["fixtures/roadmap-merge/vectors.json"],
    ],
    ["the short names' shared cases", ["fixtures/short-names/vectors.json"]],
  ])(
    "runs the editor's and the API's jobs and the full-stack E2E for %s",
    (_case, paths) => {
      expect(classify(...paths)).toBe(outputs(true, false, true, true))
    },
  )

  it.each([
    [
      "the API's generated schemas",
      ["packages/api-types/src/generated/zod.gen.ts"],
    ],
    [
      "the public read's generated schemas",
      ["packages/api-types/src/public/generated/zod.gen.ts"],
    ],
  ])(
    "runs every app's jobs and the full-stack E2E, but not the images' scan, for %s",
    (_case, paths) => {
      expect(classify(...paths)).toBe(outputs(true, true, true, true))
    },
  )

  it("runs every app's jobs for the public site's built-in lists, which the editor and API mirror (STY-272)", () => {
    expect(classify("apps/public-site/scripts/sheet-lists.ts")).toBe(
      outputs(true, true, true, true),
    )
  })

  it("runs the public site's and the API's jobs and the full-stack E2E for the public site's category IDs", () => {
    expect(classify("apps/public-site/src/lib/types.ts")).toBe(
      outputs(false, true, true, true),
    )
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
    ["one code file among documentation", ["docs/a.md", "eslint.config.ts"]],
  ])(
    "runs every app's jobs, the images' scan and the infrastructure's checks for %s",
    (_case, paths) => {
      expect(classify(...paths)).toBe(EVERYTHING)
    },
  )

  it.each([
    ["the Terraform", ["infra/envs/dev/service.tf", "infra/.tflint.hcl"]],
    [
      "the Cloud Build configs and scripts",
      ["infra/cloudbuild/deploy-dev.yaml"],
    ],
    ["the infrastructure's Markdown", ["infra/envs/dev/README.md"]],
    ["the hosting runbook", ["docs/operations/google-cloud-hosting.md"]],
  ])("runs only the infrastructure's checks for %s", (_case, paths) => {
    expect(classify(...paths)).toBe(
      outputs(false, false, false, false, false, true),
    )
  })

  it("runs every app's jobs for the example sheets, which each app's tests read", () => {
    expect(classify("fixtures/sheets/ProductA.csv")).toBe(
      outputs(true, true, true, true),
    )
  })

  it.each([
    ["the ports the apps serve on", "scripts/worktree/dev-ports.ts"],
    ["what runs the apps' ESLint", "scripts/lint/cached.sh"],
  ])("runs the editor's and the public site's jobs for %s", (_case, path) => {
    expect(classify(path)).toBe(outputs(true, true, false, true))
  })

  it.each([
    "dev-containers.sh",
    "dev_stack_checks.py",
    "http_checks.py",
    "image-verify.sh",
    "verify-dev-stack.sh",
    "verify-image.sh",
  ])("runs only the images' job for scripts/container/%s", (name) => {
    expect(classify(`scripts/container/${name}`)).toBe(
      outputs(false, false, false, true),
    )
  })

  it.each(["scripts/container/trivy-scan.sh", ".trivyignore.yaml"])(
    "runs only the images' job, with its scan, for %s",
    (path) => {
      expect(classify(path)).toBe(outputs(false, false, false, true, true))
    },
  )

  it("runs the images' scan and the infrastructure's checks for the pinned tools both run", () => {
    expect(classify("scripts/ci/pinned-tools.sh")).toBe(
      outputs(false, false, false, true, true, true),
    )
  })

  it("runs only the API-built public site's check for its install check", () => {
    expect(classify("scripts/ci/deploy-install-check.sh")).toBe(
      outputs(false, false, false, false, false, false, true),
    )
  })

  it.each([
    "infra/envs/dev/containers/roadmaps.json",
    "infra/envs/dev/containers/roadmaps-public.json",
  ])(
    "runs the API's jobs, the full-stack E2E and the infrastructure's checks for dev's container commands (%s)",
    (path) => {
      expect(classify(path)).toBe(
        outputs(false, false, true, true, false, true),
      )
    },
  )

  it("runs every app's jobs, but not the images' scan, for every app's code", () => {
    expect(
      classify(
        "apps/editor/src/main.tsx",
        "apps/public-site/src/main.tsx",
        "apps/api/src/roadmaps_api/app.py",
      ),
    ).toBe(outputs(true, true, true, true))
  })

  it.each([
    ["the editor's manifest", ["apps/editor/package.json"], true, false],
    ["the API's manifest", ["apps/api/pyproject.toml"], false, true],
    ["the API's lockfile", ["apps/api/uv.lock"], false, true],
    ["the API's Python version", ["apps/api/.python-version"], false, true],
    ["the dev tools image", ["apps/api/dev-tools.Dockerfile"], false, true],
    [
      "the dev tools image's ignore file",
      ["apps/api/dev-tools.Dockerfile.dockerignore"],
      false,
      true,
    ],
  ])(
    "runs the images' scan, with its app's jobs, for %s",
    (_case, paths, editor, api) => {
      expect(classify(...paths)).toBe(outputs(editor, false, api, true, true))
    },
  )

  it("runs every app's jobs and the images' scan for the generated package's manifest", () => {
    expect(classify("packages/api-types/package.json")).toBe(
      outputs(true, true, true, true, true),
    )
  })

  it("reads a last path with no newline after it", () => {
    const result = spawnSync(SCRIPT, {
      input: "docs/a.md\napps/public-site/src/main.tsx",
      encoding: "utf8",
    })
    expect(result.stdout).toBe(outputs(false, true, false, false))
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
    scripts: { "api:seed": "a", "site:test": "a", postinstall: "a", test: "a" },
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

  const withScripts = (scripts: Record<string, string>): string =>
    JSON.stringify({ ...BASE, scripts: { ...BASE.scripts, ...scripts } })

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), "classify-changes-"))
    mkdirSync(join(repo, "scripts/ci"), { recursive: true })
    copyFileSync(SCRIPT, join(repo, "scripts/ci/classify-changes.sh"))
    writeFileSync(join(repo, "package.json"), JSON.stringify(BASE))
    git("init", "-q")
    git("add", "-A")
    git("commit", "-q", "-m", "base")
  })

  afterEach(() => {
    rmSync(repo, { recursive: true, force: true })
  })

  it.each([
    [
      "the editor's",
      withScripts({ "editor:lint": "b" }),
      [true, false, false, true],
    ],
    [
      "the public site's",
      withScripts({ "site:test": "b" }),
      [false, true, false, false],
    ],
    [
      "the API's",
      withScripts({ "api:other": "b" }),
      [false, false, true, true],
    ],
    [
      "both the public site's and the API's",
      withScripts({ "site:test": "b", "api:seed": "b" }),
      [false, true, true, true],
    ],
    [
      "the API's, one removed",
      JSON.stringify({
        ...BASE,
        scripts: { "site:test": "a", postinstall: "a", test: "a" },
      }),
      [false, false, true, true],
    ],
  ] as const)("runs only its app's jobs for a script of %s", (...row) => {
    const [, manifest, [editor, site, api, fullStack]] = row
    expect(compare(manifest)).toBe(outputs(editor, site, api, fullStack))
  })

  it.each([
    ["an install script", withScripts({ postinstall: "b" })],
    ["a script of no app", withScripts({ "api-types:check": "b" })],
    ["a script named as an app", withScripts({ api: "b" })],
    [
      "an app's script and another",
      withScripts({ "api:seed": "b", test: "b" }),
    ],
    [
      "a dependency beside an app's script",
      JSON.stringify({
        scripts: { ...BASE.scripts, "api:seed": "b" },
        devDependencies: { vitest: "2" },
      }),
    ],
    [
      "a new field beside an app's script",
      JSON.stringify({
        ...BASE,
        scripts: { ...BASE.scripts, "api:seed": "b" },
        packageManager: "pnpm@1.0.0",
      }),
    ],
    ["only its layout", JSON.stringify(BASE, null, 2)],
    ["scripts that are no object", JSON.stringify({ ...BASE, scripts: "a" })],
    ["a manifest that is no JSON", "{"],
    ["an empty manifest", ""],
  ])("runs every job for %s", (_case, manifest) => {
    expect(compare(manifest)).toBe(EVERYTHING)
  })

  it.each([
    ["a base Git does not know", "no-such-ref"],
    ["an empty base", ""],
  ])("runs every job given %s", (_case, base) => {
    expect(compare(withScripts({ "api:seed": "b" }), base)).toBe(EVERYTHING)
  })

  it("still runs every job for another path beside an app's script", () => {
    expect(
      compare(withScripts({ "api:seed": "b" }), "HEAD", "pnpm-lock.yaml"),
    ).toBe(EVERYTHING)
  })
})
