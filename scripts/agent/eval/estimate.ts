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

interface Cost {
  minutes: number
  tokens: number
  price: number
}
const written = ({ minutes, tokens, price }: Cost) =>
  `${minutes.toFixed()} trial minutes, ${(tokens / 1e6).toFixed(1)}M tokens and $${price.toFixed()} at list price`

/** `runs` is the folder that every run's own is in. An attempt's minutes are those it was under way, so they hold no wait. */
export function estimate(
  run: Pick<Run, "arms" | "parallel">,
  owed: readonly TrialId[],
  runs: string,
) {
  const past = globSync(join(runs, "*/run.json")).flatMap(attemptsOf)
  const kinds = owed.map((trial) => kindOf(run, trial))
  const all: Cost = { minutes: 0, tokens: 0, price: 0 }
  let [known, longest] = [0, 0]
  const lines = [...new Set(kinds)].sort().map((kind) => {
    const { length } = kinds.filter((one) => one === kind)
    const like = past.filter((one) => one.kind === kind)
    const label = `  ${String(length)} ${kind}`
    if (like.length === 0) return `${label}: no past attempts to go by`
    const projected = (key: keyof Cost) =>
      mean(like.map((one) => one[key])) * length
    const cost = {
      minutes: projected("minutes"),
      tokens: projected("tokens"),
      price: projected("price"),
    }
    all.minutes += cost.minutes
    all.tokens += cost.tokens
    all.price += cost.price
    known += length
    longest = Math.max(longest, cost.minutes / length)
    return `${label}: ${written(cost)}`
  })
  if (known === 0) return lines.join("\n")
  // However many go at once, a run lasts as long as its longest trial.
  const elapsed = Math.max(longest, all.minutes / run.parallel)
  const unknown = owed.length - known
  return [
    ...lines,
    `  In all ${written(all)}. About ${elapsed.toFixed()} minutes with up to ${String(run.parallel)} at once.`,
    `  Waits for sign-in renewal and usage limits come on top${unknown > 0 ? `, as do the ${String(unknown)} trials with no past` : ""}.`,
  ].join("\n")
}
