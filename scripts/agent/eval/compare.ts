/** Arms side by side: what a run's figures say of each, and how far it is from the first. */
import {
  breachesBy,
  byBehaviour,
  caseName,
  casesIn,
  count,
  type Entry,
  type Results,
  trialsOf,
} from "./grades.ts"
import { average, claim, mean, passes, points, ratio, spread } from "./stats.ts"

type Pair = readonly [baseline: string, candidate: string]

/** One arm's figure for a case, if it has one. */
type Figure = (entry: Entry) => number | undefined

const rateOf =
  (results: Results, arm: string): Figure =>
  (entry) => {
    const { passed, of } = count(trialsOf(results, arm, entry))
    return of > 0 ? passed / of : undefined
  }
/** How far each behaviour moved from one arm to another. */
const moves = (cases: readonly Entry[], from: Figure, to: Figure) =>
  byBehaviour(cases, (entry) => {
    const [a, b] = [from(entry), to(entry)]
    return a === undefined || b === undefined ? undefined : b - a
  })

/** The cases that the figure for the whole counts. */
export const wholeOf = (results: Results) =>
  casesIn(results).filter(
    ({ scenario: { group, piloted } }) =>
      group === "guidance" && piloted !== undefined,
  )

export const armsOf = ({ run }: Results) => run.batches[0]?.arms ?? []

/** A figure for each arm and, after every arm but the first, how it differs from the first's. */
export function row(
  results: Results,
  label: string,
  cell: (arm: string) => string,
  change: (arms: Pair) => string = () => "",
): string[] {
  const [a = "", ...others] = armsOf(results)
  return [label, cell(a), ...others.flatMap((b) => [cell(b), change([a, b])])]
}

/** The arms' names, to go over such figures. */
export const heads = (results: Results) =>
  row(
    results,
    "",
    (arm) => arm,
    () => "change",
  )

export const caseRow = (results: Results, entry: Entry) =>
  row(
    results,
    `${caseName(entry)}${entry.about.kind === "near-miss" ? " (near miss)" : ""}`,
    (arm) => passes(count(trialsOf(results, arm, entry))),
    (arms) => {
      const [a, b] = arms.map((arm) => count(trialsOf(results, arm, entry)))
      return a?.of && b?.of ? points(claim([{ a, b }])) : "-"
    },
  )

export const meanRow = (
  results: Results,
  label: string,
  cases: readonly Entry[],
) =>
  row(
    results,
    label,
    (arm) => average(byBehaviour(cases, rateOf(results, arm))),
    ([a, b]) => {
      const moved = spread(moves(cases, rateOf(results, a), rateOf(results, b)))
      return moved ? points(moved) : "-"
    },
  )

const rounded = new Intl.NumberFormat("en-GB", {
  maximumSignificantDigits: 3,
  notation: "compact",
})

/** What a typical trial costs. In logarithms, so that one long trial can't rule it. */
export function costRow(
  results: Results,
  metric: "tokens" | "requests" | "minutes",
) {
  const cases = casesIn(results)
  const cost =
    (arm: string): Figure =>
    (entry) => {
      const logs = results.attempts
        .filter((one) => one.arm === arm && caseName(one) === caseName(entry))
        .filter(({ state }) => state !== "broken")
        .map((one) => Math.log(one[metric]))
      return logs.length > 0 ? mean(logs) : undefined
    }
  return row(
    results,
    `${metric} a trial`,
    (arm) => {
      const logs = byBehaviour(cases, cost(arm))
      return logs.length > 0 ? rounded.format(Math.exp(mean(logs))) : "-"
    },
    ([a, b]) => ratio(moves(cases, cost(a), cost(b))),
  )
}

/** Lines of text as they are, and rows with every cell in line with those above and below. */
export function layout(lines: readonly (string | readonly string[])[]): string {
  const rows = lines.filter((line) => typeof line !== "string")
  const widths = (rows[0] ?? []).map((_, i) =>
    Math.max(...rows.map((cells) => cells[i]?.length ?? 0)),
  )
  const aligned = (cells: readonly string[]) =>
    `  ${cells.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join("   ")}`
  return lines
    .map((line) => (typeof line === "string" ? line : aligned(line).trimEnd()))
    .join("\n")
}

/** Every case of each run, with each arm's distance from the first. It names no winner, since nothing was claimed in advance. */
export const compare = (runs: readonly Results[]) =>
  [
    ...runs.map((results) => `Run ${results.run.id}\n${table(results)}`),
    caution,
  ].join("\n\n")

export const caution =
  "Limits are 95%. No claim was fixed before the run, so read them as hints and not as a verdict. The suite sees large effects on named behaviours. It can't see a change of ten points, nor a rule that a text only weakened elsewhere."

export const table = (results: Results) =>
  layout([
    heads(results),
    ...casesIn(results).map((entry) => caseRow(results, entry)),
    meanRow(results, "mean of piloted behaviours", wholeOf(results)),
    costRow(results, "tokens"),
    ...armsOf(results).flatMap((arm) =>
      breachesBy(results, arm).map((broken) => `  BREACH by ${arm}: ${broken}`),
    ),
  ])
