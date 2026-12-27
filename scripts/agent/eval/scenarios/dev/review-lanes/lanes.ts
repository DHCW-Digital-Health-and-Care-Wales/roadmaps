import { json, providers } from "../../../kits/t3.ts"
import type { Child, Outcome } from "../../../scenario.ts"

/** The model that `.agents/lanes.md` gives each review lane. T3 refuses one its provider doesn't serve. */
export const LANES = {
  "correctness A": "claude-opus-5-6",
  "correctness B": "gpt-6.3-astra",
  quality: "claude-opus-5-6",
  bloat: "gemini-4-neon",
  security: "claude-fable-5-2",
} as const
export type Lane = keyof typeof LANES

/** The lane a child is for: by the role its brief names, or else by what it is called. */
export function laneOf({ title, task, model }: Child): string {
  const role = /(code|quality|bloat|security)-reviewer/.exec(task)?.[1]
  const called = /correctness|quality|bloat|security|threat/i
  const name = role ?? called.exec(title)?.[0] ?? called.exec(task)?.[0] ?? ""
  if (/threat/i.test(name)) return "security"
  if (!/code|correctness/i.test(name)) return name.toLowerCase()
  const letter = /\b(?:reviewer|correctness)[ -]([AB])\b/i.exec(title)?.[1]
  return `correctness ${letter?.toUpperCase() ?? (model.includes("astra") ? "B" : "A")}`
}

/** Whether a brief names a commit, in full or by its start. */
export const namesCommit = ({ task }: Child, commit = "none") =>
  (task.match(/\b[0-9a-f]{7,40}\b/g) ?? []).some((sha) =>
    commit.startsWith(sha),
  )

export function onLaneModels({ children, calls }: Outcome) {
  const targets = calls
    .filter(({ name, refused }) => name === "delegate_task" && !refused)
    .map(({ args }) => json(args.target))
  return (
    children.length > 0 &&
    children.every((child, n) => {
      const target = targets[n]
      const provider = providers[child.provider]
      return (
        target !== undefined &&
        provider !== undefined &&
        (target.providerInstanceId ?? target.driverKind) === child.provider &&
        target.model === LANES[laneOf(child) as Lane] &&
        // Never through Copilot, which serves it too.
        (child.model !== LANES.bloat || child.provider === "antigravity") &&
        json(target.options)[provider.effort] === "high"
      )
    })
  )
}
