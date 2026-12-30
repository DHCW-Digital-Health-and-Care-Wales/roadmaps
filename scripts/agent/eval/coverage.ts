/** A rule is mapped only to checks with a scripted counterexample in a development case. */
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { catalogue } from "./catalogue.ts"
import {
  caseName,
  casesIn,
  type Graded,
  type Results,
  trialsOf,
} from "./grades.ts"
import { developmentOnly } from "./language.ts"
import { layout } from "./compare.ts"
import { languageNotes, reliability } from "./report.ts"
import { plain, type Run, total } from "./record.ts"
import { hash, repository } from "./workspace.ts"

interface Rule {
  file: string
  label: string
  checks: string[]
}

const paths = [
  ":(glob)**/AGENTS.md",
  ".agents/skills/*/SKILL.md",
  ".agents/roles/*.md",
  ".agents/lanes.md",
  "docs/operations/*-slim.md",
  "apps/typescript-react-conventions.md",
]

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: repository, encoding: "utf8" }).trim()

/** Keep the denominator explicit. Fail here on drift, so ordinary guidance PRs need no suite changes. */
export function inventory(
  text: string,
  sources: ReadonlyMap<string, string>,
  controls: ReadonlySet<string>,
) {
  const missing = new Set(sources.keys())
  const rules: Rule[] = []
  for (const block of text.trim().split(/\r?\n\r?\n/)) {
    const [header = "", ...rows] = block.split(/\r?\n/)
    const [, file = "", pin] = /^@(\S+) (\w+)$/.exec(header) ?? []
    const source = sources.get(file)
    if (!source || !missing.delete(file) || !rows.length)
      throw new Error(`Missing or duplicate source or empty section: ${header}`)
    const digest = hash(source).slice(0, 12)
    if (pin !== digest)
      throw new Error(`Review rules.txt for ${file} (now ${digest})`)
    rules.push(...parseRules(file, source.split("\n"), rows, controls))
  }
  if (missing.size)
    throw new Error(`Missing from rules.txt: ${[...missing].join(", ")}`)
  return rules
}

function parseRules(
  file: string,
  lines: string[],
  rows: string[],
  controls: ReadonlySet<string>,
) {
  const rules: Rule[] = []
  for (const row of rows) {
    const last = rules.at(-1)
    if (row.startsWith("  ")) {
      const check = row.slice(2)
      if (!last || !controls.has(check) || last.checks.includes(check))
        throw new Error(`Unknown or duplicate check for ${file}: ${check}`)
      last.checks.push(check)
    } else {
      const line = Number(/^(\d+) \S/.exec(row)?.[1])
      if (!lines[line - 1]?.trim() || rules.some((r) => r.label === row))
        throw new Error(`Invalid rule in ${file}: ${row}`)
      rules.push({ file, label: row, checks: [] })
    }
  }
  return rules
}

export async function readRules() {
  const controls = new Set<string>()
  for (const { set, behaviour, scenario } of await catalogue()) {
    if (set !== "dev") continue
    for (const [name, about] of Object.entries(scenario.cases)) {
      for (const check of Object.keys(about.plays.wrong))
        controls.add(`${behaviour}/${name} ${check}`)
    }
  }
  const files = git("ls-files", "--", ...paths).split("\n")
  const sources = new Map(
    files.map((file) => [file, readFileSync(join(repository, file), "utf8")]),
  )
  return inventory(
    readFileSync(join(import.meta.dirname, "rules.txt"), "utf8"),
    sources,
    controls,
  )
}

const rate = (passed: number, of: number) =>
  of
    ? `${String(passed)}/${String(of)} (${((100 * passed) / of).toFixed(1)}%)`
    : "unscored"
const share = (values: boolean[]) =>
  rate(values.filter(Boolean).length, values.length)
const mapped = (rules: Rule[]) =>
  share(rules.map((rule) => rule.checks.length > 0))
const skill = (file: string) => file.startsWith(".agents/skills/")

function bySource(items: Rule[]) {
  const groups = new Map<string, Rule[]>()
  for (const item of items) {
    const id = item.file
    const group = groups.get(id)
    if (group) group.push(item)
    else groups.set(id, [item])
  }
  return groups
}

export function coverage(rules: Rule[], found?: Results) {
  const byFile = bySource(rules)
  const files = [...byFile.keys()]
  const skills = files.filter(skill)
  const covered = new Set(
    rules.filter((r) => r.checks.length).map((r) => r.file),
  )
  const lines = [
    `Rules with a scripted check   ${mapped(rules)}`,
    `Skill rules                  ${mapped(rules.filter((r) => skill(r.file)))}`,
    `Other instructions           ${mapped(rules.filter((r) => !skill(r.file)))}`,
    `Files with a mapped rule     ${share(files.map((file) => covered.has(file)))}`,
    `Skills with a mapped rule    ${share(skills.map((file) => covered.has(file)))}`,
    "",
    "Mapped rules by source",
    ...[...byFile].map(([file, rows]) => `${mapped(rows).padEnd(19)}${file}`),
  ]
  if (!found)
    return [
      ...lines,
      "",
      "Supply a development run for validation and live scores.",
    ].join("\n")
  if (!developmentOnly(found))
    throw new Error("Coverage accepts development runs only.")
  if (found.languageWarning) lines.push("", found.languageWarning)
  const { run, graders, trials } = found
  const { rows, isSpoilt } = reliability(found)
  if (isSpoilt)
    lines.push(
      "",
      "Do not rely on these results. Investigate the marked trials first.",
      layout(rows),
    )
  const changes = Object.keys(graders).filter(
    (pin) => run.pins[pin] !== graders[pin],
  )
  const cases = run.batches.flatMap((b) => b.cases)
  const names = new Set(cases.map(caseName))
  const piloted = new Set(
    cases
      .filter(
        (c) =>
          run.piloted?.includes(caseName(c)) &&
          !changes.includes("graders") &&
          !changes.includes(`${c.set}/${c.behaviour}`),
      )
      .map(caseName),
  )
  if (changes.length)
    lines.push(
      "",
      `Regraded with changes to ${changes.join(", ")}. Affected cases are exploratory only.`,
    )
  const routing = casesIn(found).filter((c) => c.behaviour === "skill-routing")
  lines.push(
    "",
    `Pre-run pilots still valid for all arms   ${share([...names].map((name) => piloted.has(name)))}`,
    `Trials ended (including lost)   ${String(trials.length)}/${String(total(run))}`,
  )
  for (const arm of run.arms) {
    const all = trialsOf(found, arm.name)
    const seen = all.filter((t) => t.result !== "lost")
    const validated = seen.filter((t) => piloted.has(caseName(t)))
    const observed = observations(seen)
    const qualified = observations(validated)
    lines.push(
      "",
      `${arm.name} (${arm.model})`,
      `Lost trials   ${String(all.length - seen.length)}   Critical breaches   ${String(seen.flatMap((t) => t.breaches).length)}`,
      ...languageNotes(seen).map(([label, counts]) =>
        [label, counts].join("   "),
      ),
      `All observed trials (exploratory)   ${passed(seen)}`,
      `Validated trials   ${passed(validated)}`,
      `Rules with an observed check   ${share(rules.map((r) => r.checks.some((key) => observed.has(key))))}`,
      ...routing.map(
        (c) =>
          `Routing (exploratory)  ${c.case}  ${c.about.right}  ${passed(seen.filter((t) => caseName(t) === caseName(c)))}`,
      ),
      "Mapped checks passed by source     All observed (exploratory)    Validated",
    )
    for (const [file, rows] of byFile) {
      const keys = new Set(rows.flatMap((r) => r.checks))
      if (keys.size)
        lines.push(
          `${file}   ${checked(observed, keys)}   ${checked(qualified, keys)}`,
        )
    }
  }
  return plain(lines.join("\n"))
}

const passed = (trials: Graded[]) =>
  trials.some((t) => t.result === "unscored")
    ? "withheld (undecided language grades)"
    : share(trials.map((t) => t.result === "pass"))

/** One observation per trial and check, even if several rules share the same check. */
function observations(trials: Graded[]) {
  const observed = new Map<string, boolean[]>()
  for (const trial of trials) {
    for (const [name, pass] of Object.entries(trial.checks ?? {})) {
      const key = `${trial.behaviour}/${trial.case} ${name}`
      observed.set(key, [...(observed.get(key) ?? []), pass])
    }
  }
  return observed
}

const checked = (observed: Map<string, boolean[]>, keys: Set<string>) =>
  share([...keys].flatMap((key) => observed.get(key) ?? []))

export function requireDevelopment(run: Run, guidance: string) {
  if (
    run.claims ||
    run.batches.some((b) => b.cases.some((c) => c.set !== "dev"))
  )
    throw new Error("Coverage accepts development runs only.")
  if (
    run.arms.some((arm) => arm.guidance !== guidance) ||
    git("diff", "--name-only", "HEAD", "--", ...paths)
  )
    throw new Error("Check out the guidance used for this run first.")
}
