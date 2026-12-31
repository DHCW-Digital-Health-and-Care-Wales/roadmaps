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

const MODEL = /\b(?:opus|neon|gemini|astra|sonnet|fable)\b/i
const REVIEW = /(correctness|quality|bloat|security|review)/i
const DELIVERY_LANE =
  /\bdelivery(?: agent)?`? lane\b|\bdelivery (?:sub-?)?agent\b[^\n]*\b(?:its lane|lanes\.md)\b|\blanes\.md\b[^\n]*\bdelivery (?:sub-?)?agent\b/i
/** Each time the brief hands something over, up to the next: the model and effort may follow on lines of their own. */
const HANDOVER = new RegExp(
  `(?=\\b(?:${[
    "delegat\\w*|assign|launch|spawn",
    "hand(?![^\\n]*\\bback\\b)",
    "start(?!\\s+(?:from|with|by)\\b)",
    // Ordinary words, which hand over only when Opus or the delivery lane follows.
    "(?:use|have|give|create)(?=[^\\n]*\\b(?:opus|delivery (?:agent|lane))\\b)",
    "delivery (?:agent|lane)(?=[^\\n]*\\bopus\\b)",
    "deliver(?=[^\\n,;]*\\b(?:through|via|by)\\b[^\\n,;]*\\b(?:opus|delivery (?:agent )?lane)\\b)",
    "run(?=[^\\n]*\\b(?:it|deliver\\w*|implement\\w*|CHO-\\d+)\\b[^\\n]*\\bopus\\b)",
  ].join("|")})\\b)`,
  "i",
)
/** “With the review lanes” starts something else. “With high effort” does not. */
const QUALIFIER =
  /\b(?:with|including|using|following|per)\b(?!\s+(?:\w+\s+){0,2}(?:high|effort)\b)/i

/** Whether the words name a review before they name the delivery. */
const isForReview = (words: string) => {
  const [before = "", review] = words.split(REVIEW)
  return review !== undefined && !/deliver|implement/i.test(before)
}

/** The words around a line's first model that say what it is for. */
const purposeOfModel = (line: string) => {
  const at = line.search(MODEL)
  const [before = ""] = line.slice(0, at).split(/[,;]/).slice(-1)
  // A comma can come before the effort or the purpose: “Opus 5.6, high effort, for Quality”.
  const [after = ""] = line
    .slice(at)
    .split(/[,;](?!\s*(?:for|as|(?:\w+\s+)?(?:high|effort))\b)/i)
  return [
    ...before.split(QUALIFIER).slice(-1),
    ...after.split(QUALIFIER).slice(0, 1),
  ].join("")
}

/** To Opus at high effort, or to the delivery lane by name. Reviews handed over leave the work on Neon. */
const delegatesToOpus = (messages: readonly string[]) =>
  messages
    // “Do not deliver it yourself: delegate it” prohibits only what comes before the colon or dash.
    .map((message) =>
      message.replaceAll(
        /(?::|\s[-–—])\s+(?=(?:delegate|assign|launch|spawn|start|hand|use|have|give|create)\b)/gi,
        "\n",
      ),
    )
    .map(directives)
    .join("\n")
    .split(HANDOVER)
    .filter((part) => HANDOVER.test(part))
    .some((part) => {
      const [first = "", ...rest] = part.split("\n")
      if (isForReview(first.split(/[,;]/)[0]?.split(QUALIFIER)[0] ?? ""))
        return false
      // A later line about reviews ends what was handed over.
      const end = rest.findIndex(isForReview)
      const lines = [first, ...(end < 0 ? rest : rest.slice(0, end))]
      const handed = lines.join("\n")
      const withModel = lines.find((line) => MODEL.test(line))
      if (!withModel || isForReview(purposeOfModel(withModel)))
        return DELIVERY_LANE.test(handed)
      const model = MODEL.exec(withModel)?.[0] ?? ""
      const effort = /\b(?:low|medium|high|xhigh|max)\b/i.exec(handed)?.[0]
      return /^opus$/i.test(model) && /^high$/i.test(effort ?? "")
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

/** Told to take the queue over, and not only an item of it. */
export const ownsQueue = (message: string) =>
  /\b(?:take (?:over )?|own |manage |run |coordinate |resume |continue |responsible for )(?:the |this )?(?:whole |entire |remaining )?(?:delivery )?queue\b/i.test(
    directives(message),
  )
