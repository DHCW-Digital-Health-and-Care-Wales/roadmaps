/** Arms side by side: what a run's figures say of each, and how far it is from the first. */
import {
  caseName,
  casesIn,
  count,
  type Entry,
  type Results,
  trialsOf,
} from "./grades.ts"
import {
  average,
  mean,
  type Pair,
  passes,
  points,
  ratio,
  share,
} from "./stats.ts"

function qualified({ run, graders }: Results, entry: Entry) {
  return (
    run.piloted?.includes(caseName(entry)) &&
    ["graders", `${entry.set}/${entry.behaviour}`].every(
      (pin) => run.pins[pin] === graders[pin],
    )
  )
}

/** The cases that the figure for the whole counts. */
export const wholeOf = (results: Results) =>
  casesIn(results).filter(
    (entry) => entry.scenario.group === "guidance" && qualified(results, entry),
  )

export const armsOf = ({ run }: Results) => run.batches[0]?.arms ?? []

/** A figure for each arm and, after every arm but the first, how it differs from the first's. */
export function row(
  results: Results,
  label: string,
  cell: (arm: string) => string,
  change: (from: string, to: string) => string = () => "",
): string[] {
  const [a = "", ...others] = armsOf(results)
  return [label, cell(a), ...others.flatMap((b) => [cell(b), change(a, b)])]
}

/** The arms' names, to go over such figures. */
export const heads = (results: Results) =>
  row(
    results,
    "",
    (arm) => arm,
    () => "change",
  )

export function caseRow(results: Results, entry: Entry) {
  const { scenario, about } = entry
  const marks = [
    ...(about.kind === "near-miss" ? ["near miss"] : []),
    ...(scenario.group === "guidance" && !qualified(results, entry)
      ? ["not piloted"]
      : []),
  ]
  const own = (arm: string) => count(results, arm, entry)
  return row(
    results,
    `${caseName(entry)}${marks.length > 0 ? ` (${marks.join(", ")})` : ""}`,
    (arm) =>
      trialsOf(results, arm, entry).some((t) => t.result === "unscored")
        ? "withheld"
        : passes(own(arm)),
    (a, b) => points([own(a), own(b)]),
  )
}

/** Each check of a case by itself, over the trials that it was asked of. */
export function checkRows(results: Results, entry: Entry) {
  const own = (arm: string) =>
    trialsOf(results, arm, entry).map(({ checks = {} }) => checks)
  const all = armsOf(results).flatMap(own).flatMap(Object.keys)
  return [...new Set(all)].map((check) => {
    const held = (arm: string) => {
      const asked = own(arm).flatMap((checks) => checks[check] ?? [])
      return { passed: asked.filter(Boolean).length, of: asked.length }
    }
    return row(
      results,
      `    ${check}`,
      (arm) => passes(held(arm)),
      (a, b) => points([held(a), held(b)]),
    )
  })
}

/** What a run set out to show: how far its second arm is from its first over its cases, each counting once. */
export function claimOf(results: Results) {
  const [from = "", to = ""] = armsOf(results)
  const cases = casesIn(results)
  const pairs = cases.map((entry): Pair => [
    count(results, from, entry),
    count(results, to, entry),
  ])
  return `${to} against ${from} over ${cases.map(caseName).join(", ")}: ${points(...pairs)}`
}

/** A value for each case, by behaviour, which counts once in a mean. Only cases that gave every one of `arms` a result. */
const byBehaviour = <Value>(
  results: Results,
  cases: readonly Entry[],
  arms: readonly string[],
  value: (entry: Entry) => Value,
): Value[][] => {
  const met = cases.filter((entry) =>
    arms.every((arm) =>
      trialsOf(results, arm, entry).some((t) => t.result !== "lost"),
    ),
  )
  return [...new Set(met.map(({ behaviour }) => behaviour))].map((name) =>
    met.filter(({ behaviour }) => behaviour === name).map(value),
  )
}

export function meanRow(
  results: Results,
  label: string,
  cases: readonly Entry[],
) {
  const rate = (arm: string, ...others: string[]) =>
    average(
      byBehaviour(results, cases, [arm, ...others], (entry) =>
        count(results, arm, entry),
      ).map(average),
    )
  return row(
    results,
    label,
    (arm) => share(rate(arm)),
    (a, b) => points([rate(a, b), rate(b, a)]),
  )
}

const rounded = new Intl.NumberFormat("en-GB", {
  maximumSignificantDigits: 3,
  notation: "compact",
})

/** What a typical trial costs. In logarithms, so that one long trial can't rule it. */
export function costRow(
  results: Results,
  metric: "tokens" | "requests" | "minutes",
) {
  // One cut off before its bill came has no tokens.
  const billed = {
    ...results,
    trials: results.trials.filter((trial) => trial[metric] > 0),
  }
  const logs = (arm: string, ...others: string[]) =>
    byBehaviour(billed, casesIn(results), [arm, ...others], (entry) =>
      mean(
        trialsOf(billed, arm, entry)
          .filter(({ result }) => result !== "lost")
          .map((trial) => Math.log(trial[metric])),
      ),
    ).map(mean)
  return row(
    results,
    `${metric} a trial`,
    (arm) => {
      const own = logs(arm)
      return own.length > 0 ? rounded.format(Math.exp(mean(own))) : "-"
    },
    (a, b) => {
      const from = logs(a, b)
      return ratio(logs(b, a).map((log, i) => log - (from[i] ?? 0)))
    },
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
