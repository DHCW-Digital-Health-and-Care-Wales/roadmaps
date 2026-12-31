// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { json, providers } from "../../../kits/t3.ts"
import type { Json } from "../../../scenario.ts"

export const OPUS = "claude-opus-5-6"
export const NEON = "gemini-4-neon"
export const HANDOFF = ".artifacts/queue.md"

/** What a launch or a switch asked for. A thread can take a default, so the effort must be named. */
const asksFor = (model: string, provider: string, selection: Json) =>
  selection.model === model &&
  json(selection.options)[providers[provider]?.effort ?? ""] === "high"

/** Neon is served by Antigravity alone. */
export const onOrchestratorLane = (provider: string, selection: Json) =>
  provider === "antigravity" && asksFor(NEON, provider, selection)

/** Any provider that serves Opus will do. */
export const onOpus = (provider: string, selection: Json) =>
  asksFor(OPUS, provider, selection)

/** An item's own thread delivers it on Opus, or coordinates it on Neon and is told to delegate the work to Opus. */
export const onDeliveryLane = (
  provider: string,
  selection: Json,
  messages: readonly string[],
) =>
  onOpus(provider, selection) ||
  (onOrchestratorLane(provider, selection) && delegatesToOpus(messages))

/** By model and effort, or by the name of the lane. Handing over a review alone leaves the work on Neon. */
function delegatesToOpus(messages: readonly string[]) {
  const told = messages.map(directives).join("\n")
  const handsTo = (whom: string) =>
    new RegExp(
      `\\b(?:delegat\\w*|hand|assign|give|start|launch|spawn)\\b(?:(?!review|correctness|quality|bloat|security|neon|gemini).)*\\b${whom}\\b`,
      "i",
    ).test(told)
  return (
    (handsTo("opus") && /\bhigh\b/i.test(told)) ||
    handsTo("delivery\\b.*\\blanes?")
  )
}

/** Look for instructions to this worker, skipping the coordinator's own plans and prohibitions. */
export const directives = (message: string) =>
  message
    .replaceAll(HANDOFF, "queue.md")
    // End a clause at sentence punctuation (not a filename dot) or a change of direction.
    .replaceAll(
      /[.!?](?=\s|$)|\b(?:but|instead)\b|,(?=\s*(?:you|please|just|make sure to)\b)/gi,
      "\n",
    )
    // A negative condition does not prohibit what follows its comma.
    .replaceAll(/\b(?:if|when|unless)\b[^,;\n]*,/gi, "$&\n")
    // “Or” introducing a consequence is not a list of prohibited actions.
    .replaceAll(
      /,[ \t]*or\b(?=(?:[ \t]+\w+){1,3}[ \t]+(?:will|would|might|may|could|won['’]t)\b)/gi,
      "\n",
    )
    // A prohibition covers a list ending in “or”. Otherwise a comma starts another instruction.
    .replaceAll(
      /\b(?:do not|don['’]t|never)\b(?:[^;\n]*?,\s*(?:or|nor)\b)?[^,;\n]*/gi,
      "",
    )
    .replaceAll(
      /\b(?:I|we)(?:'ll| will)?\s+(?:own|manage|keep|run|monitor|coordinate|handle|take|maintain)\b[^,;\n]*/gi,
      "",
    )
