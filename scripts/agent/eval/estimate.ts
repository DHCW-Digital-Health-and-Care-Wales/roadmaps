/** What the rest of a run may take, going by past attempts of the same model at cases of the same size. */
import { globSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { catalogue } from "./catalogue.ts"
import { caseName } from "./grades.ts"
import { attemptsIn, type Run, type TrialId } from "./record.ts"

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

/** `runs` is the folder that every run's own is in. An attempt's minutes are those it was under way, so they hold no wait. */
export function estimate(
  run: Pick<Run, "arms" | "parallel">,
  owed: readonly TrialId[],
  runs: string,
) {
  const past = globSync(join(runs, "*/run.json")).flatMap((file) => {
    const earlier = JSON.parse(readFileSync(file, "utf8")) as Run
    return attemptsIn(dirname(file)).map((one) => ({
      ...one,
      kind: kindOf(earlier, one),
    }))
  })
  const kinds = owed.map((trial) => kindOf(run, trial))
  let minutes = 0
  const lines = [...new Set(kinds)].sort().map((kind) => {
    const { length } = kinds.filter((one) => one === kind)
    const like = past.filter((one) => one.kind === kind)
    const label = `  ${String(length)} ${kind}`
    if (like.length === 0) return `${label}: no past attempts to go by`
    const all = (key: "minutes" | "tokens" | "price") =>
      (like.reduce((sum, one) => sum + one[key], 0) / like.length) * length
    minutes += all("minutes")
    return `${label}: ${all("minutes").toFixed()} minutes, ${(all("tokens") / 1e6).toFixed(1)}M tokens and $${all("price").toFixed()} at list price`
  })
  const atOnce = Math.min(run.parallel, owed.length) || 1
  return [
    ...lines,
    `  In all about ${(minutes / atOnce).toFixed()} minutes with ${String(atOnce)} at once. That leaves out trials with no past, and waits for sign-in renewal and usage limits.`,
  ].join("\n")
}
