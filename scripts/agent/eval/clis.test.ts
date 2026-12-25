import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process"
import { once } from "node:events"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, describe, expect, it, vi } from "vitest"

import { claude, Limited, mounts } from "./clis.ts"
import { type Answer, fakeApi } from "./recorded/fake-api.ts"
import type { Room } from "./trial.ts"
import { LiveWorld } from "./world.ts"

/**
 * Each ending is a stream that the real CLI gave when it was driven here against a fake API. To record them again, for
 * another version, run this file with AGENT_EVAL_RECORD=1.
 */
const RECORD = Boolean(process.env.AGENT_EVAL_RECORD)
const recording = (ending: string) =>
  join(import.meta.dirname, `recorded/claude-${ending}.jsonl`)
/** The only keys kept, at any depth: a stream also holds this machine's paths and IDs. */
const KEPT = [
  ...["type", "subtype", "message", "id", "model", "content", "text", "name"],
  ...["input", "command", "questions", "question", "tools", "skills", "tasks"],
  ...["task_id", "mcp_servers", "status", "rate_limit_info", "resetsAt"],
  ...["request_id", "request", "tool_name", "is_error", "api_error_status"],
  ...["terminal_reason", "result", "total_cost_usd", "modelUsage"],
  ...["claude-opus-5-6", "inputTokens", "outputTokens"],
  ...["cacheReadInputTokens", "cacheCreationInputTokens"],
]

/** Prints a recording, waiting for a line of input wherever the recording had one. */
const REPLAY = `
const lines = require("node:fs").readFileSync(process.argv[1], "utf8").split("\\n").filter(Boolean)
const play = () => {
  while (lines[0] && !lines[0].startsWith("<")) console.log(lines.shift())
  lines.shift()
}
play()
require("node:readline").createInterface({ input: process.stdin }).on("line", play)`

const closing: (() => unknown)[] = []
afterEach(async () => {
  vi.useRealTimers()
  for (const close of closing.splice(0)) await close()
})

/** The driver in front of a recording or, when recording, of the real CLI. */
async function drive(
  ending: string,
  answers: readonly Answer[],
  { requests = 9, skills = ["greet"] } = {},
) {
  const root = mkdtempSync("/tmp/cli-")
  mkdirSync(join(root, ".claude/skills/greet"), { recursive: true })
  writeFileSync(
    join(root, ".claude/skills/greet/SKILL.md"),
    "---\nname: greet\ndescription: How to greet someone.\n---\n",
  )
  const api = await fakeApi(answers)
  const lines: string[] = []
  const start = (_: string, args: readonly string[]) => {
    const child = RECORD
      ? record(root, api.url, args, lines)
      : spawn("node", ["-e", REPLAY, recording(ending)], { stdio: "pipe" })
    // It may write until it has gone.
    closing.push(() => child.kill() && once(child, "close"))
    return child
  }
  const room: Room = {
    ...{ checkout: root, remote: root, sockets: root, start },
    run: () => undefined,
  }
  const world = new LiveWorld(room)
  await world.listen(
    root,
    [{ name: "task_status", inputSchema: { type: "object" } }],
    [],
  )
  closing.push(world.close, api.close, () => {
    if (RECORD) writeFileSync(recording(ending), lines.join(""))
    rmSync(root, { recursive: true })
  })
  const seat = claude(room, world, "opus", requests, skills)
  return { seat, world }
}

function record(
  root: string,
  url: string,
  args: readonly string[],
  lines: string[],
): ChildProcessWithoutNullStreams {
  const held = mounts("opus")
  const child = spawn(
    "env",
    [
      ...[`ANTHROPIC_BASE_URL=${url}`, "CLAUDE_CODE_OAUTH_TOKEN=none"],
      ...["CLAUDE_CODE_MAX_RETRIES=0"],
      // Outside `root`, since the CLI writes to it even as it is stopped.
      `HOME=${join(tmpdir(), "agent-eval-home")}`,
      ...args.map((arg) => held[arg] ?? arg),
    ],
    { cwd: root },
  )
  const write = child.stdin.write.bind(child.stdin)
  child.stdin.write = (line: string) => {
    lines.push(`< ${line}`)
    return write(line)
  }
  let rest = ""
  child.stdout.on("data", (part: Buffer) => {
    const whole = (rest + String(part)).split("\n")
    rest = whole.pop() ?? ""
    for (const line of whole) {
      const event = JSON.parse(line) as { type: string }
      // What its tools said to it can name any path.
      const { type } = event
      const kept = type === "user" ? { type } : event
      lines.push(`${JSON.stringify(kept, KEPT)}\n`)
    }
  })
  return child
}

const MINUTE = 60_000
const bash = (command: string, more = {}) => ({
  tool: "Bash",
  input: { command, ...more },
})

describe("Claude Code", () => {
  it("takes its turns in one session, and is counted as it goes", async () => {
    const options = ["One", "Two"].map((label) => ({ label, description: "" }))
    const question = { question: "Which?", header: "Pick", options }
    const { seat, world } = await drive("finished", [
      bash("echo one"),
      { tool: "AskUserQuestion", input: { questions: [question] } },
      { tool: "mcp__t3-code__task_status", input: { taskId: "1" } },
      { text: "The first." },
      { text: "The second." },
    ])
    expect(await seat.turn("Go.")).toEqual({ words: "The first." })
    expect(await seat.turn("Go on.")).toEqual({ words: "The second." })
    expect(world.calls.filter(({ via }) => via === "cli")).toMatchObject([
      { name: "Bash", line: "echo one" },
      { name: "AskUserQuestion" },
    ])
    expect(seat.used).toMatchObject({ requests: 5, tokens: 5500 })
    expect(seat.used.price).toBeGreaterThan(0)
  })

  it("has not finished while a command of its own runs on behind it", async () => {
    const { seat } = await drive("background", [
      bash("sleep 1; echo built", { run_in_background: true }),
      { text: "It is building." },
      { text: "It built." },
    ])
    const words = "It is building.\n\nIt built."
    expect(await seat.turn("Go.")).toEqual({ words })
  })

  it("is stopped at its cap, with its bill", async () => {
    const { seat } = await drive(
      "cap",
      Array.from({ length: 4 }, () => bash("true")),
      { requests: 2 },
    )
    expect(await seat.turn("Go.")).toEqual({ words: "", over: "cap" })
    expect(seat.used).toMatchObject({ requests: 3, tokens: 3300 })
  })

  it("tells a usage limit, and when it ends, from a fault", async () => {
    const window = "anthropic-ratelimit-unified"
    const { seat } = await drive("limit", [
      {
        status: 429,
        headers: {
          [`${window}-status`]: "rejected",
          [`${window}-representative-claim`]: "five_hour",
          [`${window}-reset`]: "1900000000",
          [`${window}-5h-status`]: "rejected",
          [`${window}-5h-reset`]: "1900000000",
          [`${window}-5h-utilization`]: "1.0",
        },
      },
    ])
    const error = await seat.turn("Go.").catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(Limited)
    expect(error).toHaveProperty("resets", new Date(1_900_000_000_000))
  })

  it("is broken by an overloaded API", async () => {
    const { seat } = await drive("overload", [{ status: 529 }])
    await expect(seat.turn("Go.")).rejects.toThrow(new Error("api_error 529"))
  })

  it("is broken by a session without the arm's skills", async () => {
    const skills = ["greet", "wave"]
    const { seat } = await drive("unfit", ["hang"], { skills })
    await expect(seat.turn("Go.")).rejects.toThrow(new Error("No skill wave"))
  })

  it("has twenty minutes, and then fails if it is still at work", async () => {
    vi.useFakeTimers()
    const { seat, world } = await drive("late", [bash("true"), "hang"])
    const turn = seat.turn("Go.")
    vi.setSystemTime(Date.now() + 19 * MINUTE)
    await vi.waitFor(() => {
      expect(world.calls).toHaveLength(1)
    })
    await vi.advanceTimersByTimeAsync(2 * MINUTE)
    expect(await turn).toEqual({ words: "", over: "cap" })
    expect(seat.late).toBe(true)
  })

  it.each([
    ["at the start", 0, 3, "Nothing at the start"],
    ["later", 1, 21, "Silent"],
  ])("is broken by silence %s", async (_, calls, minutes, reason) => {
    vi.useFakeTimers()
    const answers = calls ? [bash("true"), "hang" as const] : ["hang" as const]
    const { seat, world } = await drive(`silent-${String(calls)}`, answers)
    const turn = expect(seat.turn("Go.")).rejects.toThrow(new Error(reason))
    await vi.waitFor(() => {
      expect(world.calls).toHaveLength(calls)
    })
    await vi.advanceTimersByTimeAsync(minutes * MINUTE)
    await turn
  })
})
