import type { Json, Refusal } from "../scenario.ts"
import tools from "../t3/baseline/tools.json" with { type: "json" }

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

/** The simulator checks keys, types and enums from the same definitions it advertises.
 * Product codecs and service-specific constraints remain upstream. */
interface Schema {
  type?: string
  properties?: Readonly<Record<string, Schema>>
  required?: readonly string[]
  enum?: readonly string[]
  items?: Schema
  anyOf?: readonly Schema[]
}
const schemas = new Map<string, Schema>(
  tools.map(({ name, inputSchema }) => [name, inputSchema]),
)

/** What a T3 tool makes of its arguments, before any rule answers. */
export function accept(tool: string, args: Json): Json | Refusal {
  const schema = schemas.get(tool)
  // No rule answers a tool that is not listed, so the engine marks a gap.
  if (!schema) return args
  const faults: string[] = []
  const kept = fit(schema, args, faults, tool)
  const { instanceId, ...selection } = json(kept.modelSelection)
  faults.push(
    ...unserved(json(kept.target)),
    ...unserved({ providerInstanceId: instanceId, ...selection }),
  )
  return faults[0] ? failure(faults[0]) : kept
}

/** T3 rejects unknown top-level keys and unknown delegation target keys. Other nested objects
 * stay lenient because the advertised schema merges alternatives. */
function fit(schema: Schema, args: Json, faults: string[], path: string): Json {
  const { properties = {}, required = [] } = schema
  if (!path.includes(".") || path === "delegate_task.target") {
    const prefix = path.includes(".") ? "target." : ""
    const unknown = Object.keys(args).find(
      (key) => !Object.hasOwn(properties, key),
    )
    if (unknown !== undefined) {
      const allowed = Object.keys(properties).map((key) => prefix + key)
      faults.push(
        `Unknown argument "${prefix}${unknown}". Accepted arguments: ${allowed.join(", ") || "none"}.`,
      )
    }
  }
  const kept: Record<string, unknown> = {}
  for (const [key, kind] of Object.entries(properties)) {
    const value = args[key]
    if (value === undefined) {
      if (required.includes(key)) faults.push(`Missing key "${key}"`)
    } else if (kind.properties && isObject(value))
      kept[key] = fit(kind, value, faults, `${path}.${key}`)
    else if (matches(kind, value)) kept[key] = value
    else {
      const wanted =
        kind.enum?.join(" | ") ?? kind.type ?? "one of the listed alternatives"
      faults.push(
        `Expected ${wanted} at "${key}", got ${JSON.stringify(value)}`,
      )
    }
  }
  return kept
}
function matches(schema: Schema, value: unknown): boolean {
  if (schema.anyOf) return schema.anyOf.some((kind) => matches(kind, value))
  if (schema.enum) return schema.enum.includes(text(value))
  if (schema.type === "array") {
    const { items } = schema
    return (
      Array.isArray(value) &&
      (!items || value.every((one) => matches(items, one)))
    )
  }
  if (schema.type === "object") return isObject(value)
  if (schema.type === "integer") return Number.isInteger(value)
  return !schema.type || typeof value === schema.type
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
export const capabilities = (own: { provider: string; model: string }) => ({
  inheritedProviderInstanceId: own.provider,
  inheritedModel: own.model,
  providers: Object.entries(providers).map(([providerInstanceId, one]) => ({
    providerInstanceId,
    canRunChildTask: true,
    models: one?.models.map((id) => {
      return { id, options: [{ id: one.effort, values: EFFORTS }] }
    }),
  })),
})
