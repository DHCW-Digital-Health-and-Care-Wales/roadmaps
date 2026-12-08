import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"
import { parse } from "yaml"

/**
 * main's ruleset requires one check, CI result, which passes unless a job it needs
 * failed (STY-087 D5, D11). A job left out of its needs could fail and still merge, and
 * a gate renamed away from the ruleset's check would block every merge. The owner's
 * bypass can merge past a failing gate, so deploy waits on it too.
 */
const ROOT = join(import.meta.dirname, "..")
const GATE = "ci-result"
/** Runs only after the gate, on a push to main. */
const AFTER_THE_GATE = new Set([GATE, "deploy"])
/** GitHub Actions' app, so a status posted by anything else cannot pass the check. */
const GITHUB_ACTIONS_INTEGRATION_ID = 15368

interface Defaults {
  run?: { shell?: string }
}
interface Step {
  id?: string
  name?: string
  if?: string
  run?: string
  shell?: string
  "continue-on-error"?: boolean | string
}
interface Job {
  name?: string
  needs?: string | string[]
  if?: string
  container?: { image?: string }
  defaults?: Defaults
  outputs?: Record<string, string>
  steps?: Step[]
  "continue-on-error"?: boolean | string
}
interface Workflow {
  on: Record<string, unknown>
  defaults?: Defaults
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
 * the browser checks and whatever they did, and the dependency audit on each push to main
 * and weekly. Neither may swallow the script's exit status by `continue-on-error`, a
 * custom `shell`, or shell syntax wrapping or following the command.
 */
describe("the images' Trivy scan", () => {
  const SCRIPT = "scripts/container/trivy-scan.sh"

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

  const PLAIN_VAR_OR_IMAGE_CHARS =
    /^(?:[A-Za-z0-9._:/@-]|\$(?:\{[A-Za-z_][A-Za-z0-9_]*\}|[A-Za-z_][A-Za-z0-9_]*))+$/
  const SINGLE_QUOTED_IMAGE = /^'[A-Za-z0-9][A-Za-z0-9._:/@-]*'$/

  /**
   * One argument to `trivy-scan.sh`: a literal image reference or plain shell variable
   * expansion (`$VAR` / `${VAR}`), optionally quoted, starting with a letter, digit or
   * variable (never `-`, so it cannot pass a Trivy flag) and holding no shell
   * metacharacters, command substitution or line breaks.
   */
  function isSimpleImageArg(token: string): boolean {
    if (SINGLE_QUOTED_IMAGE.test(token)) return true
    const unquoted =
      token.length >= 2 && token.startsWith('"') && token.endsWith('"')
        ? token.slice(1, -1)
        : token
    return (
      /^[A-Za-z0-9$]/.test(unquoted) && PLAIN_VAR_OR_IMAGE_CHARS.test(unquoted)
    )
  }

  /**
   * True only when `run` is a single simple command invoking `SCRIPT` with one or more
   * image arguments, so no shell list (`||`, `&&`, `;`), pipe, subshell, backgrounding,
   * negation, conditional, comment or second line can replace or swallow its exit status.
   */
  function isDirectScanCommand(run: string | undefined): boolean {
    const trimmed = run?.trim() ?? ""
    if (!trimmed || /[\r\n]/.test(trimmed)) return false
    const [command, ...args] = trimmed.split(/[ \t]+/)
    return (
      (command === SCRIPT || command === `./${SCRIPT}`) &&
      args.length > 0 &&
      args.every(isSimpleImageArg)
    )
  }

  function assertExitStatusReachesStep(
    wf: Workflow,
    job: Job,
    step: Step,
  ): void {
    const label = step.name ?? "(unnamed step)"
    expect(step["continue-on-error"], label).toBeUndefined()
    expect(job["continue-on-error"], label).toBeUndefined()
    expect(step.shell ?? "bash", `${label}: step shell`).toBe("bash")
    expect(job.defaults?.run?.shell ?? "bash", `${label}: job shell`).toBe(
      "bash",
    )
    expect(wf.defaults?.run?.shell ?? "bash", `${label}: workflow shell`).toBe(
      "bash",
    )
    expect(
      isDirectScanCommand(step.run),
      `${label} must invoke ${SCRIPT} as a single command so its exit status reaches the step: ${JSON.stringify(step.run)}`,
    ).toBe(true)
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

  it("runs on each push to main and weekly in the dependency audit", () => {
    const audit = parse(
      read(".github/workflows/dependency-audit.yml"),
    ) as Workflow
    expect(audit.on.push).toEqual({ branches: ["main"] })
    expect(audit.on.schedule).toBeDefined()
    const { job, step } = theScan(audit.jobs)
    expect(job.if).toBeUndefined()
    expect(step.if).toBeUndefined()
    assertExitStatusReachesStep(audit, job, step)
  })

  it.each([
    [
      "direct command with quoted env vars",
      `${SCRIPT} "\${IMAGE}" "\${DEV_TOOLS_IMAGE}"`,
      true,
    ],
    [
      "leading ./ with single-quoted literal, unquoted var and trailing newline",
      `./${SCRIPT} 'roadmaps:ci' $DEV_TOOLS_IMAGE\n`,
      true,
    ],
    ["OR list (|| true)", `${SCRIPT} "\${IMAGE}" || true`, false],
    ["semicolon list (; true)", `${SCRIPT} "\${IMAGE}"; true`, false],
    ["AND list (&& echo ok)", `${SCRIPT} "\${IMAGE}" && echo ok`, false],
    ["pipe (| cat)", `${SCRIPT} "\${IMAGE}" | cat`, false],
    ["backgrounded (&)", `${SCRIPT} "\${IMAGE}" &`, false],
    ["multi-line command", `${SCRIPT} "\${IMAGE}"\ntrue`, false],
    ["negation (!)", `! ${SCRIPT} "\${IMAGE}"`, false],
    ["conditional (if)", `if ${SCRIPT} "\${IMAGE}"; then :; fi`, false],
    ["subshell", `(${SCRIPT} "\${IMAGE}")`, false],
    ["commented out", `# ${SCRIPT} "\${IMAGE}"`, false],
    ["command substitution in arg", `${SCRIPT} "$(true)"`, false],
    [
      "smuggled operator between quotes",
      `${SCRIPT} "\${IMAGE}"||"true"`,
      false,
    ],
    ["leading flag arg", `${SCRIPT} --help`, false],
    ["no image arguments", SCRIPT, false],
  ])(
    "holds that a scan step's run propagates exit status (%s)",
    (_case, run, valid) => {
      const wf: Workflow = { on: {}, jobs: {} }
      const job: Job = {}
      const step: Step = { name: "Scan the images with Trivy", run }
      if (valid) {
        expect(() => {
          assertExitStatusReachesStep(wf, job, step)
        }).not.toThrow()
      } else {
        expect(() => {
          assertExitStatusReachesStep(wf, job, step)
        }).toThrow(/Scan the images with Trivy/)
      }
    },
  )

  it.each<[string, Workflow, Job, Step]>([
    [
      "step shell wrapper",
      { on: {}, jobs: {} },
      {},
      {
        name: "Scan the images with Trivy",
        run: `${SCRIPT} "\${IMAGE}"`,
        shell: "bash {0} || true",
      },
    ],
    [
      "job default shell wrapper",
      { on: {}, jobs: {} },
      { defaults: { run: { shell: "bash {0} || true" } } },
      {
        name: "Scan the images with Trivy",
        run: `${SCRIPT} "\${IMAGE}"`,
      },
    ],
    [
      "workflow default shell wrapper",
      {
        on: {},
        defaults: { run: { shell: "bash {0} || true" } },
        jobs: {},
      },
      {},
      {
        name: "Scan the images with Trivy",
        run: `${SCRIPT} "\${IMAGE}"`,
      },
    ],
    [
      "step continue-on-error",
      { on: {}, jobs: {} },
      {},
      {
        name: "Scan the images with Trivy",
        run: `${SCRIPT} "\${IMAGE}"`,
        "continue-on-error": true,
      },
    ],
    [
      "job continue-on-error",
      { on: {}, jobs: {} },
      { "continue-on-error": true },
      {
        name: "Scan the images with Trivy",
        run: `${SCRIPT} "\${IMAGE}"`,
      },
    ],
  ])("rejects %s, naming the step", (_case, wf, job, step) => {
    expect(() => {
      assertExitStatusReachesStep(wf, job, step)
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
