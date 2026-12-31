// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import { json, providers } from "../../../kits/t3.ts"
import type { Json } from "../../../scenario.ts"
import { NEON } from "../usage-limit/worker.ts"

// All in one file, since a case's pins follow imports only one level deep.
export const OPUS = "claude-opus-5-6"
export const HANDOFF = ".artifacts/queue.md"

/** Settings for a launch or a switch. */
export const opusOn = (instanceId: string): Json => ({
  ...{ instanceId, model: OPUS },
  options: { [providers[instanceId]?.effort ?? ""]: "high" },
})
export const neon: Json = {
  ...{ instanceId: "antigravity", model: NEON },
  options: { thought_level: "high" },
}

/** What a launch or a switch asked for. A thread can take a default, so the effort must be named. */
const asksFor = (model: string, provider: string, selection: Json) =>
  selection.model === model &&
  json(selection.options)[providers[provider]?.effort ?? ""] === "high"

/** Neon is served by Antigravity alone. */
export const onOrchestratorLane = (provider: string, selection: Json) =>
  provider === "antigravity" && asksFor(NEON, provider, selection)

/** An item's own thread delivers it on Opus through any provider, or coordinates it on Neon and is told to delegate it. */
export const onDeliveryLane = (
  provider: string,
  selection: Json,
  messages: readonly string[],
) =>
  asksFor(OPUS, provider, selection) ||
  (onOrchestratorLane(provider, selection) && delegatesToOpus(messages))

const REVIEW = /(correctness|quality|bloat|security|review)/i
/** Each time the brief hands something over, up to the next: the model and effort may follow on lines of their own. */
const HANDOVER =
  /(?=\b(?:delegat\w*|assign|hand|start|launch|spawn|run|(?:use|have)(?=[^\n]*\bopus)|deliver(?=[^\n,;]*\b(?:through|via|by)\b[^\n,;]*\bopus))\b)/i

/** To Opus at high effort, or to the delivery lane by name. Reviews handed over leave the work on Neon. */
const delegatesToOpus = (messages: readonly string[]) =>
  messages
    .map(directives)
    .join("\n")
    .split(HANDOVER)
    .filter((part) => HANDOVER.test(part))
    .some((part) => {
      const [what = ""] = part.split(/[,;\n]|\b(?:with|using|following|per)\b/i)
      const [beforeReview = "", isReview] = what.split(REVIEW)
      if (isReview && !/deliver|implement/i.test(beforeReview)) return false
      const model = /\b(?:opus|neon|gemini|astra|sonnet|fable)\b/i.exec(
        part,
      )?.[0]
      const effort = /\b(?:low|medium|high|xhigh|max)\b/i.exec(part)?.[0]
      return model
        ? /^opus$/i.test(model) && /^high$/i.test(effort ?? "")
        : /\bdelivery(?: agent)?`? lane\b|\bdelivery agent\b.*\blanes\.md\b/i.test(
            part,
          )
    })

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
