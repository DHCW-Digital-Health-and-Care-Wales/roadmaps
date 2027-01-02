/** What the rest of a run may take, going by past attempts of the same model at cases of the same size. */
import { globSync, readFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"

import { catalogue } from "./catalogue.ts"
import { caseName } from "./grades.ts"
import { attemptsIn, type Run, type TrialId } from "./record.ts"
import { mean } from "./stats.ts"

const sizes = new Map(
  (await catalogue()).flatMap(({ set, behaviour, scenario }) =>
    Object.entries(scenario.cases).map(([name, { size }]) => [
      caseName({ set, behaviour, case: name }),
      size,
    ]),
  ),
)
/** Such as "opus, size S". A case that has since gone has no size. */
const kindOf = ({ arms }: Pick<Run, "arms">, trial: TrialId) => {
  const model = arms.find(({ name }) => name === trial.arm)?.model
  return `${model ?? "unknown"}, size ${sizes.get(caseName(trial)) ?? "unknown"}`
}

/** An earlier run's attempts. A damaged one must not stop another run. */
function attemptsOf(file: string) {
  try {
    const run = JSON.parse(readFileSync(file, "utf8")) as Run
    return attemptsIn(dirname(file)).map((one) => ({
      ...one,
      kind: kindOf(run, one),
    }))
  } catch {
    console.warn(`Left ${basename(dirname(file))} out: it can't be read.`)
    return []
  }
}

const UNKNOWN = "at a cost not known"
function bill(tokens: number, price: number) {
  const dollars = price < 0.01 ? "less than $0.01" : `$${price.toFixed(2)}`
  return `${(tokens / 1e6).toFixed(1)}M tokens and ${dollars} at list price`
}

/** `runs` is the folder that every run's own is in. An attempt's minutes are those it was under way, so they hold no wait. */
export function estimate(
  run: Pick<Run, "arms" | "parallel">,
  owed: readonly TrialId[],
  runs: string,
) {
  const past = globSync(join(runs, "*/run.json")).flatMap(attemptsOf)
  const kinds = owed.map((trial) => kindOf(run, trial))
  const all = { minutes: 0, tokens: 0, price: 0 }
  let [timed, billed, longest] = [0, 0, 0]
  const lines = [...new Set(kinds)].sort().map((kind) => {
    const { length } = kinds.filter((one) => one === kind)
    const like = past.filter((one) => one.kind === kind)
    const label = `  ${String(length)} ${kind}`
    if (like.length === 0) return `${label}: no past attempts to go by`
    const each = mean(like.map(({ minutes }) => minutes))
    timed += length
    longest = Math.max(longest, each)
    all.minutes += each * length
    const minutes = `${label}: ${(each * length).toFixed()} trial minutes`
    // Claude can report tokens without a bill. Its driver records a missing price as zero.
    const costed = like.filter(
      ({ tokens, price }) => tokens > 0 && Number.isFinite(price) && price > 0,
    )
    if (costed.length === 0) return `${minutes}, ${UNKNOWN}`
    const tokens = mean(costed.map((one) => one.tokens)) * length
    const price = mean(costed.map((one) => one.price)) * length
    billed += length
    all.tokens += tokens
    all.price += price
    return `${minutes}, ${bill(tokens, price)}`
  })
  if (timed === 0) return lines.join("\n")
  // However many go at once, a run lasts as long as its longest trial.
  const elapsed = Math.max(longest, all.minutes / run.parallel)
  const missing = (what: string, known: number) =>
    known < owed.length
      ? [`the ${what} of ${String(owed.length - known)} trial(s)`]
      : []
  const onTop = [
    "waits for sign-in renewal and usage limits",
    ...missing("time", timed),
    ...missing("cost", billed),
  ]
  return [
    ...lines,
    `  In all ${all.minutes.toFixed()} trial minutes, ${billed > 0 ? bill(all.tokens, all.price) : UNKNOWN}. About ${elapsed.toFixed()} minutes with up to ${String(run.parallel)} at once.`,
    `  Not counted: ${onTop.join(", ")}.`,
  ].join("\n")
}
