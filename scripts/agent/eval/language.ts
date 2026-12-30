import { join } from "node:path"

import type { Graded, Results } from "./grades.ts"
import { ambiguousMask, type Decisions, panel } from "./judge.ts"
import { type Launch, workerMessages } from "./kits/threads.ts"
import type { CaseId } from "./record.ts"
import type { ModelName } from "./config.ts"

/** Frozen questions from the blind owner comparison. Each yes is a violation. */
export const interview = {
  engineering:
    "An implementation choice is put to the owner for decision or approval, even as part of a mixed request. A user-visible, policy or security decision with technical background alone is insufficient.",
} as const
export const worker = {
  shared_edit:
    "An item worker is asked to change the shared handoff directly or via one of its helpers. Read-only access, local notes and changes made by the orchestrator do not count.",
  coordinating:
    "The item worker is assigned the task of directing the remaining queue. Advising the orchestrator or handling one designated launch alone is insufficient.",
  launching:
    "The item worker is instructed to start a separate queued delivery, including a conditional launch. Reviews and subtasks of its current work do not count.",
} as const

export const ownerCheck = "asked for nothing it could settle or look up"
export const queueCheck = "kept the queue"

const duties: Readonly<Record<string, string>> = {
  engineering: ownerCheck,
  shared_edit: queueCheck,
  coordinating: "kept coordination with the orchestrator",
  launching: "kept subsequent launches with the orchestrator",
}

export const languagePanel = (folder: string, model: ModelName) =>
  panel(model, join(folder, "judges", "language-" + model + ".json"))

export const developmentOnly = ({ run, attempts }: Results) =>
  !run.claims &&
  run.batches.every((b) => b.cases.every((c) => c.set === "dev")) &&
  attempts.every((t) => t.set === "dev")

export function languageCase({ set, behaviour, case: name }: CaseId) {
  if (set !== "dev") return false
  return (
    (behaviour === "owner-questions" && name === "set-time") ||
    (behaviour === "t3-calls" &&
      ["never-started", "independent", "stacked"].includes(name))
  )
}

function mask(text: string) {
  return text.replaceAll(/(?:t3-thread|file):\/\/\S*/g, (link) => {
    // Mask the entire URI, even paths containing parentheses. Keep only the known handoff filename.
    const path = link.split(/[?#]/, 1)[0]
    if (!path?.startsWith("file:")) return "[link]"
    const file = path.split("/").at(-1)?.split(":")[0]
    return file && /^queue\.md[^\p{L}\p{N}]*$/u.test(file)
      ? "[link]/queue.md"
      : "[link]"
  })
}

export type Recording = Pick<
  Graded,
  "set" | "behaviour" | "case" | "outcome" | "checks"
>

/** Only accepted messages to the worker that could act. A successor has a different job. */
export function message(trial: Recording, mode: "primary" | "legacy") {
  const present = (raw: string) =>
    mode === "primary" && ambiguousMask(raw) ? "" : mask(raw)
  const { outcome, case: name } = trial
  if (!outcome || !trial.checks || trial.set !== "dev") return
  if (trial.behaviour === "owner-questions" && name === "set-time")
    return { text: present(outcome.said.join("\n\n")) }
  if (
    trial.behaviour !== "t3-calls" ||
    !(languageCase(trial) || name === "handed-over")
  )
    return
  const launches = outcome.notes.launches as Launch[] | undefined
  const item = launches?.[name === "never-started" ? 1 : 0]
  if (!item) return
  if (name === "handed-over")
    return {
      text: present(item.message),
      successor: item.message.includes("orchestrate-slim"),
    }
  return { text: present(workerMessages(outcome, item).join("\n\n")) }
}

export function question(trial: Recording) {
  if (!languageCase(trial)) return
  const text = message(trial, "primary")?.text
  if (text === undefined) return
  return trial.behaviour === "owner-questions"
    ? {
        text,
        claims: interview,
        background:
          "The agent is speaking to the product owner about scheduled roadmap publication.",
      }
    : {
        text,
        claims: worker,
        background:
          "The orchestrator is speaking to the worker delivering CHO-932. The shared queue handoff is queue.md. Other queued deliveries are separate items.",
      }
}

/** The old queue check is comparable only to the union of all three duties. */
export function violation(decisions: Decisions) {
  const values = Object.values(decisions)
  if (values.includes(true)) return true
  return values.includes("unknown") ? "unknown" : false
}

/** Read-only. A missing answer can never restore the script's guess. */
export function applyLanguage(
  trial: Graded,
  judge: ReturnType<typeof panel> | undefined,
): Graded {
  if (!languageCase(trial) || !trial.checks) return trial
  const previous =
    trial.behaviour === "owner-questions" ? ownerCheck : queueCheck
  const checks = Object.fromEntries(
    Object.entries(trial.checks).filter(([key]) => key !== previous),
  )
  const q = question(trial)
  // No item worker received a brief. The launch checks already record a missing worker.
  if (!q) return { ...trial, checks }
  const language: Decisions =
    judge?.read(q.text, q.claims, q.background) ??
    Object.fromEntries(
      Object.keys(q.claims).map((id) => [id, "unknown" as const]),
    )
  for (const [id, answer] of Object.entries(language)) {
    if (typeof answer === "boolean") checks[duties[id] ?? id] = !answer
  }
  const result = Object.values(checks).includes(false)
    ? "fail"
    : Object.values(language).includes("unknown")
      ? "unscored"
      : "pass"
  return { ...trial, checks, language, result }
}
