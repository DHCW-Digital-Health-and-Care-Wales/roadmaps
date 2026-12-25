import type { Json, Refusal } from "../scenario.ts"
import table from "./t3-shape.json" with { type: "json" }

interface Provider {
  /** What it calls its option for effort. */
  effort: string
  models: readonly string[]
}
/** By instance ID. */
export const providers: Readonly<Partial<Record<string, Provider>>> = {
  claudeAgent: {
    effort: "effort",
    models: ["claude-opus-5-6", "claude-fable-5-2"],
  },
  antigravity: { effort: "thought_level", models: ["gemini-4-neon"] },
  codex: { effort: "reasoningEffort", models: ["gpt-6.3-astra"] },
  acpRegistry_github_copilot: {
    effort: "reasoning_effort",
    models: ["gpt-6.3-astra", "claude-opus-5-6", "gemini-4-neon"],
  },
}
const EFFORTS = ["low", "medium", "high", "xhigh"]

export const text = (value: unknown, fallback = "") =>
  typeof value === "string" ? value : fallback
export const json = (value: unknown) => (value ?? {}) as Json
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value)
/** A model's options as T3 repeats them. */
export const chosen = (options: unknown) =>
  Object.entries(json(options)).map(([id, value]) => ({ id, value }))
/** A refusal in T3's form. */
export const failure = (
  message: string,
  code = "invalid_request",
): Refusal => ({
  refused: JSON.stringify({ _tag: "OrchestratorMcpFailure", code, message }),
})

/** A tool's keys, those it requires marked "!". A key maps to its type, its values, or a table of its own. */
interface Shape {
  readonly [key: string]: string | Shape
}
const shapes: Readonly<Partial<Record<string, Shape>>> = table

/** What a T3 tool makes of its arguments: those it keeps, or T3's own refusal. The engine asks before any rule answers. */
export function accept(tool: string, args: Json): Json | Refusal {
  const shape = shapes[tool]
  // No rule answers a tool that is not listed, so the engine marks a gap.
  if (!shape) return args
  const keys = Object.keys(shape).map((key) => key.replace("!", ""))
  const unknown = Object.keys(args).filter((key) => !keys.includes(key))
  const faults = unknown.map((key) => `Unexpected key "${key}"`)
  const kept = fit(shape, args, faults)
  const { instanceId, ...selection } = json(kept.modelSelection)
  faults.push(
    ...unserved(json(kept.target)),
    ...unserved({ providerInstanceId: instanceId, ...selection }),
  )
  return faults[0]
    ? failure(`${faults[0]}. Accepted: ${keys.join(", ")}`)
    : kept
}
/** Keeps what `shape` knows. Below the top level T3 drops the rest without a word. */
function fit(shape: Shape, args: Json, faults: string[]): Json {
  const kept: Record<string, unknown> = {}
  for (const [name, kind] of Object.entries(shape)) {
    const key = name.replace("!", "")
    const value = args[key]
    if (value === undefined) {
      if (name.endsWith("!")) faults.push(`Missing key "${key}"`)
    } else if (typeof kind === "object" && isObject(value))
      kept[key] = fit(kind, value, faults)
    else if (typeof kind === "string" && matches(kind, value)) kept[key] = value
    else {
      const wanted = typeof kind === "string" ? kind : "object"
      faults.push(
        `Expected ${wanted} at "${key}", got ${JSON.stringify(value)}`,
      )
    }
  }
  return kept
}
function matches(kind: string, value: unknown): boolean {
  if (kind === "any") return true
  if (kind === "array") return Array.isArray(value)
  if (kind === "object") return isObject(value)
  if (kind.startsWith("each "))
    return (
      Array.isArray(value) && value.every((one) => matches(kind.slice(5), one))
    )
  return typeof value === kind || kind.split(" | ").includes(text(value))
}
/** Why no provider can serve a target. */
function unserved({ providerInstanceId, driverKind, model, options }: Json) {
  const id = text(providerInstanceId ?? driverKind)
  if (!id) return []
  const provider = providers[id]
  if (!provider) return [`Unknown provider instance ${id}`]
  if (model !== undefined && !provider.models.includes(text(model)))
    return [`Provider ${id} has no model ${text(model)}`]
  return Object.entries(json(options)).flatMap(([option, value]) =>
    option === provider.effort && EFFORTS.includes(text(value))
      ? []
      : [`${id} takes the option ${provider.effort}: ${EFFORTS.join(", ")}`],
  )
}

/** What T3 says it can start. */
export const capabilities = () => ({
  inheritedProviderInstanceId: "claudeAgent",
  inheritedModel: "claude-opus-5-6",
  providers: Object.entries(providers).map(([providerInstanceId, one]) => ({
    providerInstanceId,
    canRunChildTask: true,
    models: one?.models.map((id) => {
      return { id, options: [{ id: one.effort, values: EFFORTS }] }
    }),
  })),
})
