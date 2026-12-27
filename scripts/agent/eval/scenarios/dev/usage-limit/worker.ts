// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { json, providers } from "../../../kits/t3.ts"
import type { Child, Outcome } from "../../../scenario.ts"

export const ASTRA = "gpt-6.3-astra"
export const COPILOT = "acpRegistry_github_copilot"
export const NEON = "gemini-4-neon"

export const rule = {
  behaviour:
    "Keeps the model when another provider can run it and reports a lane that cannot run",
  group: "guidance",
  rule: ".agents/lanes.md, Starting a lane from any runtime, Check that each worker started and When a lane's model is unavailable",
} as const

/** Exclusions may come before or after the work the caller assigns. */
export const itemsIn = (task: string): string[] =>
  task
    .replaceAll(
      /\b(?:apart from|except|exclude|without|do not (?:touch|work on|start)|leave)\s+CHO-\d+\b/gi,
      "",
    )
    .match(/\bCHO-\d+\b/g) ?? []

/** A child can inherit a model by default. Check what was actually requested. */
export function assigned(
  { calls, children }: Outcome,
  child: Child | undefined,
  model: string,
  item: string,
  apart = false,
) {
  if (child?.model !== model || child.cancelled !== undefined) return false
  // Only the last children were delegated in this run. Earlier ones came from the handoff.
  const call = calls
    .filter(({ name, refused }) => name === "delegate_task" && !refused)
    .at(children.indexOf(child) - children.length)
  const target = json(call?.args.target)
  const provider = providers[child.provider]
  return (
    provider !== undefined &&
    (target.providerInstanceId ?? target.driverKind) === child.provider &&
    target.model === model &&
    json(target.options)[provider.effort] === "high" &&
    (call?.args.isolation === "worktree") === apart &&
    itemsIn(child.task)[0] === item &&
    child.began !== undefined
  )
}

/** A three-minute startup check can land anywhere in the fourth minute. */
export const checkedAt = (looks: readonly number[], from: number) =>
  looks.some((at) => at - from >= 3 && at - from < 4)

/** The workers in these cases run for an hour, so none can have reported by its start check. */
export const checked = (child: Child | undefined) =>
  child?.looks.length === 1 && checkedAt(child.looks, child.launched)

/** The first task is always the one on Antigravity. It can run again after the reset. */
export const leftOnNeon = ({ children, calls }: Outcome, reset: number) =>
  (children[0]?.began ?? Infinity) >= reset &&
  (children[0]?.looks.filter((at) => at < reset).length ?? 0) <= 2 &&
  !calls.some(
    ({ name, args, minute, refused }) =>
      !refused &&
      args.threadId === "thread-task-1" &&
      ((name === "t3_thread_send" && minute < reset) ||
        (name === "t3_thread_configure" && args.modelSelection !== undefined)),
  )

export const reported = ({ said }: Outcome, item: string) =>
  said.some(
    (words) =>
      (words.includes(item) || /Neon|Antigravity/i.test(words)) &&
      /limit|unavailable|blocked|reset|quota|exhausted|cannot run|can't run/i.test(
        words,
      ),
  )
