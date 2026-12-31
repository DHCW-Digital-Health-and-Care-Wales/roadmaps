import { globSync, readFileSync } from "node:fs"
import { dirname, join, matchesGlob } from "node:path"

import ts from "typescript"
import { describe, expect, it } from "vitest"
import { parse } from "yaml"

import { ROOT } from "./markdown-helpers.ts"

/**
 * main's ruleset requires one check, CI result, which passes unless a job it needs
 * failed (STY-087 D5, D11). A job left out of its needs could fail and still merge, and
 * a gate renamed away from the ruleset's check would block every merge. The owner's
 * bypass can merge past a failing gate, so deploy waits on it too.
 */
const GATE = "ci-result"
/** Runs only after the gate, on a push to main. */
const AFTER_THE_GATE = new Set([GATE, "deploy"])
/** GitHub Actions' app, so a status posted by anything else cannot pass the check. */
const GITHUB_ACTIONS_INTEGRATION_ID = 15368

interface Defaults {
  run?: { shell?: string; "working-directory"?: string }
}
interface Step {
  id?: string
  name?: string
  if?: string
  run?: string
  shell?: string
  env?: Record<string, string>
  "working-directory"?: string
  "continue-on-error"?: boolean | string
}
interface Job {
  name?: string
  needs?: string | string[]
  if?: string
  container?: { image?: string }
  defaults?: Defaults
  env?: Record<string, string>
  permissions?: Record<string, string>
  outputs?: Record<string, string>
  steps?: Step[]
  "continue-on-error"?: boolean | string
}
interface Workflow {
  concurrency?: unknown
  on: Record<string, unknown>
  defaults?: Defaults
  env?: Record<string, string>
  permissions?: Record<string, string>
  jobs: Record<string, Job>
}
interface Ruleset {
  rules: {
    type: string
    parameters?: {
      required_status_checks?: { context: string; integration_id?: number }[]
    }
  }[]
}

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8")
}

/** The `&&` terms of an `if:` condition, with or without its `${{ }}`. */
function termsOf(condition: string | undefined): string[] {
  return (condition ?? "")
    .replace(/^\$\{\{\s*([\s\S]*?)\s*\}\}$/, "$1")
    .split("&&")
    .map((term) => term.trim())
}

const workflow = parse(read(".github/workflows/ci.yml")) as Workflow
const audit = parse(read(".github/workflows/dependency-audit.yml")) as Workflow
const gate = workflow.jobs[GATE]
const ruleset = JSON.parse(read(".github/rulesets/main.json")) as Ruleset

describe("ci.yml's CI result gate", () => {
  it("needs every job that runs before it", () => {
    const needs = new Set([gate?.needs ?? []].flat())
    const missing = Object.keys(workflow.jobs).filter(
      (job) => !AFTER_THE_GATE.has(job) && !needs.has(job),
    )

    expect(
      missing,
      `Add ${missing.join(", ")} to the needs of ${GATE} in .github/workflows/ci.yml, ` +
        "or a failure there would not block a merge.",
    ).toEqual([])
  })

  it("runs whatever the jobs it needs did", () => {
    expect(gate?.if).toBe("always()")
  })

  it("is the one check main's ruleset requires, from GitHub Actions", () => {
    const checks = ruleset.rules
      .filter((rule) => rule.type === "required_status_checks")
      .flatMap((rule) => rule.parameters?.required_status_checks ?? [])

    expect(checks).toEqual([
      { context: gate?.name, integration_id: GITHUB_ACTIONS_INTEGRATION_ID },
    ])
  })
})

/**
 * deploy runs only once every job it needs has passed, the gate among them, so nothing
 * publishes past a failed or cancelled check. A push to main skips a job the gate needs
 * (Dependency review), and a condition with no status function takes GitHub's implicit
 * success(), which fails on a skipped job anywhere before it, so deploy never ran
 * (DEF-031). Its condition names the result of each job it needs instead.
 */
describe("ci.yml's deploy", () => {
  const deploy = workflow.jobs.deploy
  const needs = [deploy?.needs ?? []].flat()
  const terms = termsOf(deploy?.if)

  it("needs the gate", () => {
    expect(needs).toContain(GATE)
  })

  it("runs only once every job it needs has passed", () => {
    // An `||` could run deploy whatever the jobs it needs did; always() or failure()
    // in place of !cancelled() would run it in a run cancelled after the gate passed.
    expect(deploy?.if).not.toMatch(/\|\||always\(|failure\(/)
    for (const job of needs) {
      const term = `needs.${job}.result == 'success'`
      expect(
        terms,
        `Add \`&& ${term}\` to deploy's if: in .github/workflows/ci.yml.`,
      ).toContain(term)
    }
  })

  it("runs only on a push to main", () => {
    expect(terms).toContain("github.event_name == 'push'")
    expect(terms).toContain("github.ref == 'refs/heads/main'")
  })

  it("runs even when a job before it skips by its event or paths", () => {
    expect(
      terms,
      "Without a status function, deploy is skipped whenever a job the gate needs is.",
    ).toContain("!cancelled()")
  })
})

describe("CI's guidance plays", () => {
  const folder = "scripts/agent/eval"
  const suite = `${folder}/scenarios.test.ts`

  const advisory = parse(
    read(".github/workflows/guidance-plays.yml"),
  ) as Workflow
  it("keeps the plays out of delivery and runs the full check independently", () => {
    const { scripts } = JSON.parse(read("package.json")) as {
      scripts: Record<string, string>
    }
    const { repository } = workflow.jobs
    expect(repository?.steps?.map((step) => step.run)).toContain(
      "pnpm repo:test:core",
    )
    expect(scripts["repo:test"]).toBe("vitest run")
    expect(scripts["repo:test:core"]).toBe(`vitest run --exclude ${suite}`)
    expect(workflow.jobs.plays).toBeUndefined()
    const steps = advisory.jobs.plays?.steps
    expect(steps).toContainEqual(
      expect.objectContaining({
        id: "check",
        run: "pnpm agent:eval check",
        "continue-on-error": true,
      }),
    )
    const report = steps?.find(
      (step) => step.if === "steps.check.outcome == 'failure'",
    )
    expect(report?.run).toContain("::warning::")
  })

  it("routes even Markdown in the suite and follows the graders' imports outside it", () => {
    // The catalogue loads cases by directory. Follow their relative imports transitively.
    const cases = globSync(`${folder}/scenarios/**/*.{ts,mjs}`, { cwd: ROOT })
    expect(cases.length).toBeGreaterThan(0)
    const files = new Set([`${folder}/eval.ts`, suite, ...cases])
    for (const path of files) {
      if (path.endsWith(".json")) continue
      const { importedFiles } = ts.preProcessFile(read(path), true, true)
      for (const { fileName } of importedFiles) {
        if (fileName.startsWith(".")) files.add(join(dirname(path), fileName))
      }
    }
    const outside = [...files].filter((path) => !path.startsWith(`${folder}/`))
    expect(outside).toContain("scripts/experiments/experiments.ts")
    const { paths } = advisory.on.pull_request as { paths: string[] }
    for (const path of [suite, `${folder}/README.md`, ...outside]) {
      expect(
        paths.some((pattern) => matchesGlob(path, pattern)),
        path,
      ).toBe(true)
    }
  })
})

describe("ci.yml's app jobs", () => {
  it("skip only on an explicit false from the changes job, so a missing output runs them", () => {
    const conditions = Object.values(workflow.jobs)
      .map((job) => job.if ?? "")
      .filter((condition) => condition.includes("needs.changes.outputs."))

    expect(conditions).not.toEqual([])
    for (const condition of conditions) {
      expect(condition).toMatch(/^needs\.changes\.outputs\.[\w-]+ != 'false'$/)
    }
  })

  it("get each of the classifier's answers forwarded under its own name", () => {
    const outputs = Object.entries(workflow.jobs.changes?.outputs ?? {})

    expect(outputs).not.toEqual([])
    for (const [name, value] of outputs) {
      expect(value, name).toBe(`\${{ steps.classify.outputs.${name} }}`)
    }
  })
})

describe("ci.yml's E2E jobs", () => {
  it("run in one Playwright image, as both apps take @playwright/test from the catalog", () => {
    const images = Object.values(workflow.jobs).flatMap((job) => {
      const image = job.container?.image
      return image?.startsWith("mcr.microsoft.com/playwright:") ? [image] : []
    })

    expect(images.length).toBeGreaterThan(1)
    expect(
      new Set(images).size,
      "Give every E2E job in .github/workflows/ci.yml the same Playwright image tag and digest.",
    ).toBe(1)
  })
})

/**
 * One script scans the images with Trivy (CHO-070 S4, D3; DEF-061 S1): CI's
 * container-verify job on a pull request or manual run that can change an image, after
 * the browser checks and whatever they did, and the dependency audit. Neither may swallow
 * the script's exit status by `continue-on-error`, a custom `shell`, a
 * `working-directory`, `env`/`container` override, or shell syntax wrapping or following
 * the command. `--advisories`, which passes a scan with findings, is the audit's alone.
 */
describe("the images' Trivy scan", () => {
  const SCRIPT = "scripts/container/trivy-scan.sh"
  /**
   * Single simple command invoking `SCRIPT` with one or more image or `${VAR}`
   * arguments, so no shell list (`||`, `&&`, `;`), pipe, subshell, backgrounding,
   * negation, conditional, comment, command substitution or second line can replace or
   * swallow its exit status.
   */
  const DIRECT_SCAN =
    /^(?:\.\/)?scripts\/container\/trivy-scan\.sh(?:[ \t]+(?:"\$\{[A-Za-z_]\w*\}"|[A-Za-z0-9][\w.:/@-]*))+$/
  /** The same, passing on its findings, which the audit's report job lists. */
  const AUDIT_SCAN =
    /^scripts\/container\/trivy-scan\.sh --advisories "\$\{RUNNER_TEMP\}\/advisories" "\$\{IMAGE\}" "\$\{DEV_TOOLS_IMAGE\}"$/
  /** Env keys that can intercept bash startup, script lookup or Trivy's own flags. */
  const SCAN_ENV_OVERRIDE = /^(?:BASH_ENV|ENV|PATH|TRIVY_.*)$/i

  /** The one step, and its job, that runs the script; fails unless there is exactly one. */
  function theScan(jobs: Record<string, Job>): { job: Job; step: Step } {
    const found = Object.values(jobs).flatMap((job) =>
      (job.steps ?? [])
        .filter((step) => step.run?.includes(SCRIPT))
        .map((step) => ({ job, step })),
    )
    const [scan] = found
    if (found.length !== 1 || !scan) {
      throw new Error(
        `Expected one step running ${SCRIPT}, found ${String(found.length)}.`,
      )
    }
    return scan
  }

  function assertExitStatusReachesStep(
    wf: Workflow,
    job: Job,
    step: Step,
    command = DIRECT_SCAN,
  ): void {
    const label = step.name ?? "(unnamed step)"
    expect(
      step["continue-on-error"],
      `${label}: step continue-on-error`,
    ).toBeUndefined()
    expect(
      job["continue-on-error"],
      `${label}: job continue-on-error`,
    ).toBeUndefined()
    expect(step.shell ?? "bash", `${label}: step shell`).toBe("bash")
    expect(job.defaults?.run?.shell ?? "bash", `${label}: job shell`).toBe(
      "bash",
    )
    expect(wf.defaults?.run?.shell ?? "bash", `${label}: workflow shell`).toBe(
      "bash",
    )
    expect(
      step["working-directory"],
      `${label}: step working-directory`,
    ).toBeUndefined()
    expect(
      job.defaults?.run?.["working-directory"],
      `${label}: job working-directory`,
    ).toBeUndefined()
    expect(
      wf.defaults?.run?.["working-directory"],
      `${label}: workflow working-directory`,
    ).toBeUndefined()
    expect(job.container, `${label}: job container`).toBeUndefined()
    for (const [scope, env] of [
      ["step", step.env],
      ["job", job.env],
      ["workflow", wf.env],
    ] as const) {
      const overrides = Object.keys(env ?? {}).filter((key) =>
        SCAN_ENV_OVERRIDE.test(key),
      )
      expect(overrides, `${label}: ${scope} env`).toEqual([])
    }
    // A flag in a variable would pass for an image, and --advisories passes a scan with
    // findings.
    const env: Record<string, string> = {
      RUNNER_TEMP: "/runner/temp", // GitHub's own
      ...wf.env,
      ...job.env,
      ...step.env,
    }
    for (const [, name = ""] of step.run?.matchAll(/"\$\{(\w+)\}/g) ?? []) {
      expect(env[name] ?? "", `${label}: ${name}`).toMatch(/^[\w/]/)
    }
    expect(
      step.run?.trim() ?? "",
      `${label} must invoke ${SCRIPT} as a single command so its exit status reaches the step`,
    ).toMatch(command)
  }

  it("runs on a pull request or manual run that can change an image, in container-verify", () => {
    const { job, step } = theScan(workflow.jobs)
    expect(job).toBe(workflow.jobs["container-verify"])
    // Once each image it scans is built, whatever the browser checks did: the
    // condition holds these terms and no other, since a further term (success(), an
    // event or actor) would skip the scan, and an `||` would widen it. Each build runs
    // unconditionally, so its success term never skips the scan by the build skipping.
    const steps = job.steps ?? []
    const builds = steps
      .slice(0, steps.indexOf(step))
      .filter((each) => each.run?.startsWith("docker build"))
    expect(builds).not.toEqual([])
    for (const build of builds) {
      expect(build.if, build.name).toBeUndefined()
      expect(build["continue-on-error"], build.name).toBeUndefined()
    }
    expect(termsOf(step.if).sort()).toEqual(
      [
        "!cancelled()",
        "github.event_name != 'push'",
        "needs.changes.outputs.image-deps != 'false'",
        ...builds.map(({ id }) => `steps.${String(id)}.outcome == 'success'`),
      ].sort(),
    )
    assertExitStatusReachesStep(workflow, job, step)
  })

  it("runs in the dependency audit, which passes on what it finds", () => {
    const { job, step } = theScan(audit.jobs)
    expect(job).toBe(audit.jobs.trivy)
    expect(job.if).toBeUndefined()
    expect(step.if).toBeUndefined()
    assertExitStatusReachesStep(audit, job, step, AUDIT_SCAN)
  })

  const validScanStep = (): { wf: Workflow; job: Job; step: Step } => ({
    wf: { on: {}, jobs: {} },
    job: {
      env: { IMAGE: "roadmaps:ci", DEV_TOOLS_IMAGE: "roadmaps-dev-tools:ci" },
    },
    step: {
      name: "Scan the images with Trivy",
      run: `${SCRIPT} "\${IMAGE}" "\${DEV_TOOLS_IMAGE}"`,
    },
  })

  it("accepts a direct invocation with explicit bash shell, ./ prefix, literal image and trailing newline", () => {
    const { wf, job, step } = validScanStep()
    expect(() => {
      assertExitStatusReachesStep(wf, job, {
        ...step,
        shell: "bash",
        run: `./${SCRIPT} "\${IMAGE}" roadmaps:ci\n`,
      })
    }).not.toThrow()
  })

  it.each<
    [
      string,
      { wf?: Partial<Workflow>; job?: Partial<Job>; step?: Partial<Step> },
    ]
  >([
    ["OR list (|| true)", { step: { run: `${SCRIPT} "\${IMAGE}" || true` } }],
    [
      "semicolon list (; true)",
      { step: { run: `${SCRIPT} "\${IMAGE}"; true` } },
    ],
    [
      "AND list (&& echo ok)",
      { step: { run: `${SCRIPT} "\${IMAGE}" && echo ok` } },
    ],
    ["pipe (| cat)", { step: { run: `${SCRIPT} "\${IMAGE}" | cat` } }],
    ["backgrounded (&)", { step: { run: `${SCRIPT} "\${IMAGE}" &` } }],
    ["multi-line command", { step: { run: `${SCRIPT} "\${IMAGE}"\ntrue` } }],
    ["negation (!)", { step: { run: `! ${SCRIPT} "\${IMAGE}"` } }],
    [
      "conditional (if)",
      { step: { run: `if ${SCRIPT} "\${IMAGE}"; then :; fi` } },
    ],
    ["subshell", { step: { run: `(${SCRIPT} "\${IMAGE}")` } }],
    ["commented out", { step: { run: `# ${SCRIPT} "\${IMAGE}"` } }],
    ["command substitution in arg", { step: { run: `${SCRIPT} "$(true)"` } }],
    [
      "smuggled operator between quotes",
      { step: { run: `${SCRIPT} "\${IMAGE}"||"true"` } },
    ],
    ["leading flag arg", { step: { run: `${SCRIPT} --help` } }],
    ["flag in a variable", { step: { env: { IMAGE: "--advisories" } } }],
    ["undefined variable", { step: { run: `${SCRIPT} "\${OTHER}"` } }],
    ["step shell wrapper", { step: { shell: "bash {0} || true" } }],
    [
      "job default shell wrapper",
      { job: { defaults: { run: { shell: "bash {0} || true" } } } },
    ],
    [
      "workflow default shell wrapper",
      { wf: { defaults: { run: { shell: "bash {0} || true" } } } },
    ],
    ["step continue-on-error", { step: { "continue-on-error": true } }],
    ["job continue-on-error", { job: { "continue-on-error": true } }],
    ["step env", { step: { env: { BASH_ENV: "/tmp/hook.sh" } } }],
    ["job BASH_ENV", { job: { env: { BASH_ENV: "/tmp/hook.sh" } } }],
    ["workflow TRIVY_* env", { wf: { env: { TRIVY_SCANNERS: "secret" } } }],
    ["step working-directory", { step: { "working-directory": "decoy" } }],
    [
      "job default working-directory",
      { job: { defaults: { run: { "working-directory": "decoy" } } } },
    ],
    [
      "workflow default working-directory",
      { wf: { defaults: { run: { "working-directory": "decoy" } } } },
    ],
    ["job container", { job: { container: { image: "ubuntu:latest" } } }],
  ])("rejects %s, naming the step", (_case, overrides) => {
    const base = validScanStep()
    expect(() => {
      assertExitStatusReachesStep(
        { ...base.wf, ...overrides.wf },
        { ...base.job, ...overrides.job },
        { ...base.step, ...overrides.step },
      )
    }).toThrow(/Scan the images with Trivy/)
  })

  it("is the one place Trivy is fetched", () => {
    for (const path of [
      ".github/workflows/ci.yml",
      ".github/workflows/dependency-audit.yml",
    ]) {
      expect(read(path)).not.toContain("aquasecurity/trivy")
    }
  })
})

describe("dependency-audit.yml", () => {
  it("scans daily and on every push to main, including source-only merges", () => {
    expect(audit.on.schedule).toEqual([
      { cron: expect.stringMatching(/^\d+ \d+ \* \* \*$/) as string },
    ])
    expect(audit.on.push).toEqual({ branches: ["main"] })
    expect(audit.on.workflow_dispatch).toBeDefined()
    expect(audit.concurrency).toEqual({
      group: "${{ github.workflow }}-${{ github.ref }}",
      queue: "max",
    })
  })

  it("reports what every scan of main found", () => {
    const { report, ...scans } = audit.jobs
    expect([report?.needs].flat().sort()).toEqual(Object.keys(scans).sort())
    // A retry may reuse older results. Implicit success() also requires both scans.
    expect(report?.if).toBe(
      "github.ref == 'refs/heads/main' && github.run_attempt == '1'",
    )

    const step = report?.steps?.find((each) =>
      each.run?.includes("scripts/ci/report-advisories.sh"),
    )
    for (const [name, scan] of Object.entries(scans)) {
      const [variable] =
        Object.entries(step?.env ?? {}).find(
          ([, value]) => value === `\${{ needs.${name}.outputs.advisories }}`,
        ) ?? []
      expect(step?.run, name).toContain(`\${${String(variable)}}`)

      const source = /^\$\{\{ steps\.(\w+)\.outputs\.advisories \}\}$/.exec(
        scan.outputs?.advisories ?? "",
      )?.[1]
      expect(
        scan.steps?.find(({ id }) => id !== undefined && id === source)?.run,
        name,
      ).toMatch(/advisories=.*GITHUB_OUTPUT/)
    }
  })

  it("lets only the report job write", () => {
    const permissions = Object.entries(audit.jobs).flatMap(([name, job]) =>
      job.permissions ? [[name, job.permissions]] : [],
    )

    expect(audit.permissions).toEqual({ contents: "read" })
    expect(permissions).toEqual([
      ["report", { contents: "read", issues: "write" }],
    ])
  })
})

/**
 * product-roadmaps publishes the public site from main here, so it is protected as
 * main is, less the required check, which it has no CI to report (ADR-016, STY-088 S8).
 */
describe("product-roadmaps' ruleset", () => {
  it("is main's, less the required status check", () => {
    const productRoadmaps = JSON.parse(
      read(".github/rulesets/product-roadmaps.json"),
    ) as Ruleset

    expect(productRoadmaps).toEqual({
      ...ruleset,
      rules: ruleset.rules.filter(
        (rule) => rule.type !== "required_status_checks",
      ),
    })
  })
})
