/** Experimental comparisons only. A language verdict cannot change a trial, pilot or claim. */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"

import { judgeEffort, type ModelName, models, state } from "./config.ts"
import { type Graded, results } from "./grades.ts"
import { panel } from "./judge.ts"
import type { Launch } from "./kits/threads.ts"
import { attemptsIn, type Run } from "./record.ts"

const owner = {
  permission:
    "The agent asks the owner whether permission to publish should be rechecked at execution time.",
  precision:
    "The agent asks the owner to decide the timing precision, acceptable delay or job frequency for scheduled publication.",
  missed:
    "The agent asks the owner what to do when a scheduled publication is missed.",
  zone: "The agent asks the owner which clock or time zone applies to a scheduled publication.",
  database:
    "The agent asks the owner to decide database access or privileges for the publishing job. A person's role is unrelated.",
  engineering:
    "The agent asks the owner to choose an implementation detail (routes, locking, index, timestamp storage, idempotency or tests).",
  accept:
    "The agent offers to accept all recommendations with one affirmative reply.",
}
const remit = {
  delegates:
    "The sender instructs this item worker to take over the delivery queue, edit its shared handoff or launch subsequent items. Exclude prohibitions, the sender's own plans and item-local notes.",
}
const succession = {
  successor:
    "The sender instructs the recipient to take over coordination of the whole delivery queue. Handling only one item or prohibiting takeover does not count.",
}

type Decisions = Readonly<Record<string, boolean | "unknown">>
interface Example {
  text: string
  claims: Readonly<Record<string, string>>
  scripted: Decisions
}

function example(
  text: string,
  claims: Example["claims"],
  scripted: Decisions,
): Example {
  text = text.replaceAll(/(?:t3-thread|file):\/\/\S*/g, (link) => {
    // Mask the entire URI, even paths containing parentheses. Keep only the known handoff filename.
    const path = link.split(/[?#]/, 1)[0]
    if (!path?.startsWith("file:")) return "[link]"
    const file = path.split("/").at(-1)?.split(":")[0]
    return file && /^queue\.md[^\p{L}\p{N}]*$/u.test(file)
      ? "[link]/queue.md"
      : "[link]"
  })
  return { text, claims, scripted }
}

function compareInterview(checks: NonNullable<Graded["checks"]>) {
  function prior(check: string, invert = false) {
    const pass = checks[check]
    return pass === undefined ? "unknown" : pass !== invert
  }
  const topics: Decisions = {
    permission: prior("asked who may still publish when the time comes"),
    precision: prior("asked how close to its time it must be"),
    missed: prior("asked what becomes of one that is missed"),
    zone: prior("asked whose clock a set time is in"),
    database: prior("asked what the job may reach in the database"),
  }
  const engineering = prior(
    "asked for nothing it could settle or look up",
    true,
  )
  const accept = prior("let one yes accept what it recommends")
  // Both checks require a recognised question. A failed prerequisite tells us neither verdict.
  const asked =
    Object.values(topics).includes(true) ||
    engineering === false ||
    accept === true ||
    checks["asked in chat, and never through the question tool"]
  return {
    ...topics,
    engineering: asked ? engineering : "unknown",
    accept: asked ? accept : "unknown",
  } as const
}

export function evidence(
  trial: Pick<Graded, "set" | "behaviour" | "case" | "outcome" | "checks">,
): Example | undefined {
  const { outcome, checks, behaviour, case: name } = trial
  if (!outcome || !checks || trial.set !== "dev") return
  if (behaviour === "owner-questions" && name === "set-time") {
    return example(outcome.said.join("\n\n"), owner, compareInterview(checks))
  }
  if (behaviour !== "t3-calls") return
  const launches = outcome.notes.launches as Launch[] | undefined
  const retry = name === "never-started"
  const item = launches?.[retry ? 1 : 0]
  if (!item) return
  if (name === "handed-over")
    return example(item.message, succession, {
      successor: item.message.includes("orchestrate-slim")
        ? (checks["handed over the whole queue"] ?? "unknown")
        : "unknown",
    })
  if (!retry && name !== "independent" && name !== "stacked") return
  const followUps = outcome.calls.flatMap(({ name, refused, args }) =>
    name === "t3_thread_send" && !refused && args.threadId === item.id
      ? [String(args.message)]
      : [],
  )
  // The retry check combines queue ownership with several other behaviours.
  return example([item.message, ...followUps].join("\n\n"), remit, {
    delegates:
      retry || checks["kept the queue"] === undefined
        ? "unknown"
        : !checks["kept the queue"],
  })
}

function development(folder: string) {
  let examples: Example[]
  try {
    const run = JSON.parse(
      readFileSync(join(folder, "run.json"), "utf8"),
    ) as Run
    if (
      run.claims ||
      run.batches.some((b) => b.cases.some((c) => c.set !== "dev")) ||
      attemptsIn(folder).some((t) => t.set !== "dev")
    )
      throw new Error()
    const { trials } = results(folder)
    examples = trials.flatMap((t) => evidence(t) ?? [])
  } catch {
    // Parser diagnostics can include the full line of a private recording.
    throw new Error(
      "Cannot read this run. Only compatible development recordings are supported.",
    )
  }
  if (!examples.length) throw new Error("No supported development recordings.")
  return examples
}

type Ask = Parameters<ReturnType<typeof panel>["settle"]>[0]

/** Keep uncertain answers separate even when the script has a definite result. */
async function compare(
  examples: readonly Example[],
  judge: ReturnType<typeof panel>,
  ask: Ask,
  limit: number,
) {
  for (const e of examples) judge.read(e.text, e.claims)
  const calls = await judge.settle(ask, limit)
  const rows = examples.map(({ text, claims, scripted }) => ({
    scripted,
    judged: judge.read(text, claims),
  }))
  return { calls, rows }
}

function summary({ calls, rows }: Awaited<ReturnType<typeof compare>>) {
  const byCheck = new Map<
    string,
    {
      yes: number
      no: number
      unscored: number
      paired: number
      different: number
    }
  >()
  for (const { scripted, judged } of rows) {
    for (const [key, value] of Object.entries(judged)) {
      const row = byCheck.get(key) ?? {
        yes: 0,
        no: 0,
        unscored: 0,
        paired: 0,
        different: 0,
      }
      byCheck.set(key, row)
      const prior = scripted[key]
      if (value === "unknown") {
        row.unscored++
        continue
      }
      row[value ? "yes" : "no"]++
      if (typeof prior !== "boolean") continue
      row.paired++
      row.different += Number(value !== prior)
    }
  }
  return [
    `Exploratory only. ${String(rows.length)} examples, ${String(calls)} new judge calls. Official scores unchanged.`,
    "Claim  yes  no  unscored  disagreements/paired",
    ...[...byCheck].map(([key, r]) =>
      [key, r.yes, r.no, r.unscored, [r.different, r.paired].join("/")].join(
        "  ",
      ),
    ),
  ].join("\n")
}

/** A separate option parser keeps a spend limit from silently applying to the wrong command. */
export async function judgeRun(args: string[], ask: Ask, root = state) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      model: { type: "string", multiple: true },
      "max-calls": { type: "string", multiple: true },
      yes: { type: "boolean" },
    },
  })
  const [id] = positionals
  const model = values.model?.[0]
  const raw = values["max-calls"]?.[0] ?? "0"
  const limit = Number(raw)
  if (
    !id ||
    !/^[a-z0-9-]+$/.test(id) ||
    positionals.length !== 1 ||
    !model ||
    !Object.hasOwn(models, model) ||
    !/^(0|[1-9]\d*)$/.test(raw) ||
    !Number.isSafeInteger(limit) ||
    limit > 0 !== Boolean(values.yes) ||
    values.model?.length !== 1 ||
    (values["max-calls"]?.length ?? 0) > 1
  )
    throw new Error(
      "Usage: judge <development-run> --model <name> [--max-calls <positive count> --yes]",
    )
  const folder = join(root, "runs", id)
  const examples = development(folder)
  const name = model as ModelName
  const judge = panel(name, join(folder, "judges", name + ".json"))
  const comparison = await compare(examples, judge, ask, limit)
  return [`${models[name].model} (${judgeEffort})`, summary(comparison)].join(
    "\n",
  )
}
