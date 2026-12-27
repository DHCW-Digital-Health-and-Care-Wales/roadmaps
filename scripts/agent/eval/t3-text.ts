/** T3's own words. They stay in the state folder, and results carry only their hash. */
import { existsSync, globSync, readFileSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import { t3, t3Text } from "./config.ts"
import shapes from "./kits/t3-shape.json" with { type: "json" }
import { write } from "./record.ts"
import type { Tool } from "./world.ts"

const PREFIX = "mcp__t3-code__"
const HELP = `README.md, "Move the pins", says what to do`

/** Rebuilds the tools and instructions T3 gives an agent, from the sessions Claude Code has kept since it was installed. */
export function rebuildT3Text() {
  const installed = join(homedir(), ".t3/runtime/versions", t3)
  if (!existsSync(installed))
    throw new Error(`This machine has no T3 ${t3}, the pinned version. ${HELP}`)
  const since = statSync(installed).mtimeMs
  const tools = new Map<string, object>()
  let instructions = ""

  const collect = (value: unknown): void => {
    if (typeof value !== "object" || value === null) return
    const { name, description, input_schema: inputSchema } = value as Shown
    if (typeof name === "string" && name.startsWith(PREFIX) && inputSchema) {
      const short = name.slice(PREFIX.length)
      tools.set(short, { name: short, description, inputSchema })
    }
    Object.values(value).forEach(collect)
  }
  const sessions = globSync(join(homedir(), ".claude/projects/*/*.jsonl"))
    .map((path) => ({ path, changed: statSync(path).mtimeMs }))
    .filter(({ changed }) => changed >= since)
    .sort((a, b) => a.changed - b.changed)
  for (const { path } of sessions)
    for (const line of readFileSync(path, "utf8").split("\n")) {
      if (!line.includes('"attachment"') || !line.includes(PREFIX)) continue
      const { timestamp = "", attachment } = kept(line)
      if (!attachment || Date.parse(timestamp) < since) continue
      collect(attachment)
      instructions =
        attachment.systemPrompt
          ?.map((part) => (typeof part === "string" ? part : part.text))
          .find((part) => part.includes("## T3 Code orchestration")) ??
        instructions
    }
  if (tools.size === 0 || !instructions)
    throw new Error(`No session here has kept the text of T3 ${t3}. ${HELP}`)
  write(t3Text("tools.json"), JSON.stringify([...tools.values()]))
  write(t3Text("instructions.md"), instructions)
}

/** A line of a session, or nothing of one that is only half written. */
function kept(line: string) {
  try {
    return JSON.parse(line) as Kept
  } catch {
    return {}
  }
}
/** A tool as Claude Code writes it down. */
interface Shown {
  name?: unknown
  description?: string
  input_schema?: object
}
interface Kept {
  timestamp?: string
  attachment?: { systemPrompt?: readonly (string | { text: string })[] }
}

/** The tools whose parameters our own table gives otherwise than T3's schemas do. */
export function drift(): readonly string[] {
  const tools = JSON.parse(readFileSync(t3Text("tools.json"), "utf8")) as Tool[]
  return Object.entries(shapes)
    .filter(([name, shape]) => {
      // No session has been shown every tool.
      const tool = tools.find((one) => one.name === name)
      // The schema of one that takes nothing has no properties.
      const schema = { properties: {}, ...(tool?.inputSchema as Schema) }
      return tool && !agrees(shape, shapeOf(schema))
    })
    .map(([name]) => name)
}
type Shape = string | { readonly [key: string]: Shape }
interface Schema {
  type?: string
  properties?: Readonly<Record<string, Schema>>
  required?: readonly string[]
  enum?: readonly string[]
  items?: Schema
}
/** A schema in the table's terms. */
function shapeOf(schema: Schema): Shape {
  const { type = "any", properties, required = [], items } = schema
  if (schema.enum) return schema.enum.join(" | ")
  if (items?.enum) return `each ${items.enum.join(" | ")}`
  if (!properties) return type === "integer" ? "number" : type
  const shapes = Object.entries(properties).map(([key, value]) => [
    required.includes(key) ? `${key}!` : key,
    shapeOf(value),
  ])
  return Object.fromEntries(shapes) as Shape
}
function agrees(ours: Shape = "", theirs: Shape = ""): boolean {
  if (typeof ours === "string" || typeof theirs === "string")
    return ours === theirs || (ours === "object" && theirs !== "")
  const keys = Object.keys({ ...ours, ...theirs })
  return keys.every((key) => agrees(ours[key], theirs[key]))
}
