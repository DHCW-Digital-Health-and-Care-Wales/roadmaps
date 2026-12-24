import { spawnSync } from "node:child_process"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/** Runs the classifier as ci.yml's changes job does, with the changed paths on stdin. */
const SCRIPT = join(import.meta.dirname, "classify-changes.sh")

/**
 * The classifier's outputs: one per app, then the full-stack E2E's, which runs the editor
 * against the API (CHO-061 D5), then the API-built public site's check, whenever the
 * public site or the API runs (STY-158 S4), then whether the images' Trivy scan runs
 * (CHO-070 S4), then whether the Infrastructure job runs (STY-125 S2), each false unless
 * given.
 */
function outputs(
  editor: boolean,
  site: boolean,
  api: boolean,
  fullStack: boolean,
  imageDeps = false,
  infra = false,
): string {
  return (
    `editor=${String(editor)}\nsite=${String(site)}\napi=${String(api)}\n` +
    `full-stack=${String(fullStack)}\nsite-api=${String(site || api)}\n` +
    `image-deps=${String(imageDeps)}\ninfra=${String(infra)}\n`
  )
}

function classify(...paths: string[]): string {
  return run([], paths)
}

function run(args: string[], paths: string[]): string {
  const result = spawnSync(SCRIPT, args, {
    input: paths.map((path) => `${path}\n`).join(""),
    encoding: "utf8",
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
    [
      "the root's configuration",
      ["package.json", "pnpm-workspace.yaml", ".nvmrc"],
    ],
    ["a workflow", [".github/workflows/ci.yml"]],
    [
      "a file whose name starts as dependabot.yml",
      [".github/dependabot.yml.bak"],
    ],
    ["the CI scripts", ["scripts/ci/classify-changes.sh"]],
    ["the worktree scripts the apps read", ["scripts/worktree/dev-ports.ts"]],
    ["the container scripts", ["scripts/container/verify-image.sh"]],
    [
      "the production image's build",
      ["Dockerfile", ".dockerignore", ".trivyignore.yaml"],
    ],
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
      expect(classify(...paths)).toBe(
        outputs(true, true, true, true, true, true),
      )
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

  it("runs the editor's and the public site's jobs and the full-stack E2E for the example sheets", () => {
    expect(classify("fixtures/sheets/ProductA.csv")).toBe(
      outputs(true, true, false, true),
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
    expect(run(["--all"], ["docs/a.md"])).toBe(
      outputs(true, true, true, true, true, true),
    )
  })
})
