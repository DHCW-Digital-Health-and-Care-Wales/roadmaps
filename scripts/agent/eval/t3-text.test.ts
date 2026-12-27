import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { t3, t3Text } from "./config.ts"
import { drift, rebuildT3Text } from "./t3-text.ts"

const home = vi.hoisted(
  () => (process.env.HOME = `/tmp/home-${String(process.pid)}`),
)
const tool = (name: string, properties?: object, required?: string[]) => ({
  name: `mcp__t3-code__${name}`,
  description: "What it does.",
  input_schema: { type: "object", properties, required },
})
const task = { taskId: { type: "string" } }
/** What Claude Code writes down in a session, later ones last. */
const attachments = [
  { type: "deferred_tools_record", entries: [tool("task_status", {}, [])] },
  {
    type: "prompt_snapshot",
    tools: [tool("task_status", task, ["taskId"]), { name: "Bash" }],
    systemPrompt: ["Other words.", { text: "## T3 Code orchestration\nWait." }],
  },
  { type: "deferred_tools_record", entries: [tool("task_cancel", task, [])] },
  // It takes nothing, so it lists no properties.
  { type: "deferred_tools_record", entries: [tool("t3_worktree_status")] },
]

beforeAll(() => {
  const session = join(home, ".claude/projects/-work")
  mkdirSync(join(home, ".t3/runtime/versions", t3), { recursive: true })
  mkdirSync(session, { recursive: true })
  const timestamp = new Date(Date.now() + 60_000).toISOString()
  const lines = attachments.map((attachment) =>
    JSON.stringify({ timestamp, attachment }),
  )
  writeFileSync(join(session, "1.jsonl"), lines.join("\n"))
  rebuildT3Text()
})
afterAll(() => {
  rmSync(home, { recursive: true })
})

it("rebuilds T3's words from what sessions kept, the latest last", () => {
  const tools = readFileSync(t3Text("tools.json"), "utf8")
  expect(JSON.parse(tools)).toMatchObject([
    { name: "task_status", inputSchema: { required: ["taskId"] } },
    { name: "task_cancel" },
    { name: "t3_worktree_status" },
  ])
  expect(readFileSync(t3Text("instructions.md"), "utf8")).toMatch(/^## T3 Code/)
})

it("names each tool that our table has wrong", () => {
  // The table says that this one's ID is required.
  expect(drift()).toEqual(["task_cancel"])
})
