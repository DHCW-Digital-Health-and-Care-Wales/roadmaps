import { existsSync } from "node:fs"
import { join } from "node:path"

import { expect, it } from "vitest"

import { catalogue } from "./catalogue.ts"
import { coverage, inventory, requireDevelopment } from "./coverage.ts"
import { caseName, type Graded, type Results } from "./grades.ts"
import { hash, repository } from "./workspace.ts"

const file = ".agents/skills/example/SKILL.md"
const source = "Read it.\nReport it.\nLeave the files alone."
const header = `@${file} ${hash(source).slice(0, 12)}`
const sources = new Map([[file, source]])
const controls = new Set(["review/read looked", "review/write left it alone"])
const text = `${header}
1 Read it
  review/read looked
2 Report it
3 Leave the files alone
  review/read looked
  review/write left it alone`

it("refuses stale sources, missing files, repeated sections and checks without counterexamples", () => {
  const parse = (body: string) => inventory(body, sources, controls)
  expect(() => parse(text.replace(header, `@${file} old`))).toThrow(
    /Review rules/,
  )
  expect(() =>
    inventory(text, new Map([...sources, ["AGENTS.md", source]]), controls),
  ).toThrow(/Missing from/)
  expect(() => parse([text, text].join("\n\n"))).toThrow(/duplicate source/)
  expect(() => parse(text.replace("looked", "said so"))).toThrow(/Unknown/)
  expect(() => parse(text.replace("2 Report", "9 Report"))).toThrow(
    /Invalid rule/,
  )
})

it("keeps development scenarios pointing to real guidance", async () => {
  for (const { set, scenario } of await catalogue()) {
    if (set !== "dev") continue
    for (const part of scenario.rule.split("; ")) {
      const [path = ""] = part.split(",")
      expect(existsSync(join(repository, path)), part).toBe(true)
    }
  }
})

const read = { set: "dev", behaviour: "review", case: "read" }
const write = { ...read, case: "write" }
const arm = {
  name: "HEAD",
  commit: "abc",
  model: "opus",
  guidance: "current",
  outside: [],
} as const
const trial: Graded = {
  ...read,
  arm: arm.name,
  n: 1,
  state: "finished",
  result: "pass",
  breaches: [],
  minutes: 1,
  requests: 1,
  tokens: 1,
  price: 1,
  suspected: false,
  ended: "",
}
const found: Results = {
  run: {
    id: "run",
    started: "",
    seed: 1,
    parallel: 1,
    pins: { graders: "same" },
    arms: [arm],
    batches: [{ cases: [read, write], trials: 2, arms: [arm.name] }],
    piloted: [caseName(read)],
  },
  graders: { graders: "same" },
  attempts: [],
  trials: [
    { ...trial, checks: { looked: true } },
    { ...trial, n: 2, checks: { other: true } },
    {
      ...trial,
      ...write,
      result: "fail",
      checks: { "left it alone": false },
      breaches: ["main"],
    },
    {
      ...trial,
      ...write,
      n: 2,
      state: "broken",
      result: "lost",
    },
  ],
}
const rules = inventory(text, sources, controls)

it("counts each observed check once per source, including failures and excluding lost or conditional gaps", () => {
  const report = coverage(rules, found)
  expect(report).toMatch(/Rules with a scripted check\s+2\/3 \(66.7%\)/)
  expect(report).toContain("Lost trials   1   Critical breaches   1")
  expect(report).toContain("HEAD (opus)")
  expect(report).toContain("Validated trials   2/2 (100.0%)")
  expect(report).toContain(`${file}   1/2 (50.0%)   1/1 (100.0%)`)
  expect(
    coverage(rules, { ...found, run: { ...found.run, piloted: [] } }),
  ).toContain("Validated trials   unscored")
})

it("keeps held-out, claim, different guidance out of coverage", () => {
  const { run } = found
  const batch = {
    cases: [{ ...read, set: "held-out" }],
    arms: [arm.name],
    trials: 1,
  }
  expect(() => {
    requireDevelopment({ ...run, batches: [batch] }, "current")
  }).toThrow(/development/)
  expect(() => {
    requireDevelopment({ ...run, claims: true }, "current")
  }).toThrow(/development/)
  expect(() => {
    requireDevelopment(run, "changed")
  }).toThrow(/guidance/)
})

it.each(["graders", "dev/review"])(
  "excludes cases affected by changed %s from validated results",
  (pin) => {
    const report = coverage(rules, { ...found, graders: { [pin]: "changed" } })
    expect(report).toContain("exploratory only")
    expect(report).toContain("Validated trials   unscored")
    expect(report).toContain(`${file}   1/2 (50.0%)   unscored`)
  },
)

it("keeps each model and source separate when two sources cite the same check", () => {
  const other = "AGENTS.md"
  const report = coverage(
    [
      ...rules,
      { file: other, label: "1 Read", checks: ["review/read looked"] },
    ],
    {
      ...found,
      run: {
        ...found.run,
        arms: [arm, { ...arm, name: "second", model: "neon" }],
        batches: [
          { cases: [read, write], trials: 2, arms: [arm.name, "second"] },
        ],
      },
      trials: [
        ...found.trials,
        { ...trial, arm: "second", result: "fail", checks: { looked: false } },
        {
          ...trial,
          arm: "second",
          n: 2,
          result: "fail",
          checks: { looked: false },
        },
        {
          ...trial,
          arm: "second",
          ...write,
          checks: { "left it alone": true },
        },
      ],
    },
  )
  const [opus, neon] = report.split("second (neon)")
  expect(opus).toContain(`${other}   1/1 (100.0%)   1/1 (100.0%)`)
  expect(neon).toContain(`${other}   0/2 (0.0%)   0/2 (0.0%)`)
  expect(neon).toContain(`${file}   1/3 (33.3%)   0/2 (0.0%)`)
})

it("warns only above a tenth of one arm, including suspected simulation", () => {
  const report = (suspected: number) =>
    coverage(rules, {
      ...found,
      run: {
        ...found.run,
        batches: [{ cases: [read], trials: 10, arms: [arm.name] }],
      },
      trials: Array.from({ length: 10 }, (_, i) => ({
        ...trial,
        n: i + 1,
        suspected: i < suspected,
      })),
    })
  expect(report(1)).not.toContain("Do not rely")
  expect(report(2)).toMatch(
    /Do not rely[\s\S]*suspected a test\s+2 of 10 \(!\)/,
  )
})

it("withholds a partial rate while keeping observed checks separate from missing answers", () => {
  const report = coverage(rules, {
    ...found,
    trials: [
      ...found.trials,
      {
        ...trial,
        n: 3,
        result: "unscored",
        language: { engineering: "unknown" },
      },
    ],
  })
  expect(report).toContain(
    "language engineering   0 passed, 0 failed, 1 unscored",
  )
  expect(report).toContain("All observed trials (exploratory)   withheld")
  expect(report).toContain(`${file}   1/2 (50.0%)`)
})
