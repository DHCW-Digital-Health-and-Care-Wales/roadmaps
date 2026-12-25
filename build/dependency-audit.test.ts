import { readFileSync } from "node:fs"
import { join, matchesGlob } from "node:path"

import { describe, expect, it } from "vitest"
import { parse } from "yaml"

import { listRepositoryFiles, ROOT } from "./markdown-helpers.ts"

/**
 * The dependency audit passes whatever it finds, so a finding that never reached the
 * report job, or a lockfile whose change no longer ran it, would go unnoticed. How it runs
 * Trivy is ci-workflow.test.ts's, which holds both workflows to one scan.
 */
interface Job {
  needs?: string | string[]
  if?: string
  permissions?: Record<string, string>
  outputs?: Record<string, string>
  steps?: { id?: string; run?: string; env?: Record<string, string> }[]
}

const audit = parse(
  readFileSync(join(ROOT, ".github/workflows/dependency-audit.yml"), "utf8"),
) as {
  on: {
    schedule: { cron: string }[]
    push: { branches: string[]; paths: string[] }
  }
  permissions?: Record<string, string>
  jobs: Record<string, Job>
}

describe("the dependency audit", () => {
  it("runs daily, and on a push to main that changes what it audits or runs", () => {
    const { schedule, push } = audit.on
    expect(schedule).toEqual([
      { cron: expect.stringMatching(/^\d+ \d+ \* \* \*$/) as string },
    ])
    expect(push.branches).toEqual(["main"])

    const scripts = Object.values(audit.jobs)
      .flatMap((job) => job.steps ?? [])
      .flatMap((step) => step.run?.match(/scripts\/\S+\.sh/g) ?? [])
    const inputs = [
      ...listRepositoryFiles().filter((path) =>
        /(?:^|\/)(?:[^/]*[-.]lock(?:\.ya?ml|\.json)?|[^/]*Dockerfile[^/]*|\.dockerignore)$/.test(
          path,
        ),
      ),
      ...scripts,
      "scripts/ci/pinned-tools.sh",
      "osv-scanner.toml",
      ".trivyignore.yaml",
      ".github/workflows/dependency-audit.yml",
    ]
    expect(
      inputs.filter(
        (path) => !push.paths.some((glob) => matchesGlob(path, glob)),
      ),
    ).toEqual([])
  })

  it("reports what both scans of main found", () => {
    const report = audit.jobs.report
    const scans = [report?.needs ?? []].flat()

    expect(scans.toSorted()).toEqual(["osv-scanner", "trivy"])
    // GitHub's implicit success(): a scan that could not run reports nothing.
    expect(report?.if).toBe("github.ref == 'refs/heads/main'")
    const step = report?.steps?.at(-1)
    expect(step?.run).toBe(
      'echo "${LOCKFILES} ${IMAGES}" | scripts/ci/report-advisories.sh',
    )
    const passedOn = Object.values(step?.env ?? {})
    for (const scan of scans) {
      expect(passedOn).toContain(`\${{ needs.${scan}.outputs.advisories }}`)
      expect(audit.jobs[scan]?.outputs).toEqual({
        advisories: "${{ steps.found.outputs.advisories }}",
      })
      expect(audit.jobs[scan]?.steps?.at(-1)).toMatchObject({
        id: "found",
        run: [
          `advisories="$(paste -sd ' ' "\${RUNNER_TEMP}/advisories")"`,
          `echo "advisories=\${advisories}" >> "\${GITHUB_OUTPUT}"\n`,
        ].join("\n"),
      })
    }
  })

  it("lets only the report job write", () => {
    const writers = Object.entries(audit.jobs)
      .filter(([, job]) => job.permissions)
      .map(([name, job]) => [name, job.permissions])

    expect(audit.permissions).toEqual({ contents: "read" })
    expect(writers).toEqual([["report", { contents: "read", issues: "write" }]])
  })
})
