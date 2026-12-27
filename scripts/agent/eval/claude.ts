/** Claude Code, in one process for the whole trial. */
import { homedir } from "node:os"
import { join } from "node:path"

import { judgeEffort, models, t3Text } from "./config.ts"
import type { Json } from "./scenario.ts"
import { type Driver, Limited, type Post, Session } from "./session.ts"

const PROGRAM = "/opt/claude"
const INSTRUCTIONS = "/etc/instructions.md"
const TOOLS =
  "AskUserQuestion,Bash,Edit,EnterWorktree,ExitWorktree,NotebookEdit,Read,Skill,TaskStop,ToolSearch,Write"
const T3 = "t3-code"
/** Its updater is off, or it would soon be another version. */
const ENV = {
  DISABLE_AUTOUPDATER: "1",
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
}
/** Real milliseconds a finished turn waits for background tasks that T3 was not asked to wait for. Their end wakes the CLI. */
const TASKS = 180_000
/** And for the CLI to wake after one that ended during the turn, too late for the model to hear of it. */
const WAKE = 5_000

interface Event {
  type: string
  subtype?: string
  message?: { id: string; model: string; content: string | readonly Block[] }
  tools?: readonly string[]
  skills?: readonly string[]
  mcp_servers?: readonly { name: string; status: string }[]
  tasks?: readonly { task_id?: string }[]
  rate_limit_info?: { status: string; resetsAt?: number }
  request_id?: string
  request?: { decision_reason_type?: string; decision_reason?: string }
  is_error?: boolean
  api_error_status?: number | null
  terminal_reason?: string
  result?: string
  total_cost_usd?: number
  modelUsage?: Readonly<Record<string, Readonly<Record<string, unknown>>>>
}
interface Block {
  type: string
  text?: string
  thinking?: string
  name?: string
  input?: Json
  /** What a tool answered. */
  content?: string | readonly Block[]
}

class ClaudeCode extends Session {
  readonly #send: (line: Json) => void
  readonly #made = new Set<string>()
  #tasks = 0
  /** One has ended since the CLI last set to work. */
  #isWoken = false
  #limit: Date | undefined

  constructor(post: Post) {
    const { room, model, skills } = post
    const child = room.start("env", [
      "IS_SANDBOX=1",
      ...Object.entries(ENV).map((pair) => pair.join("=")),
      PROGRAM,
      "-p",
      "--verbose",
      "--strict-mcp-config",
      "--dangerously-skip-permissions",
      ...["--input-format", "stream-json", "--output-format", "stream-json"],
      ...["--setting-sources", "project", "--model", models[model].model],
      ...Object.entries(
        skills ? working(room.sockets, models[model].effort) : ASKED,
      ).flat(),
    ])
    super(child, post)
    this.#send = (line) => child.stdin.write(`${JSON.stringify(line)}\n`)
  }

  protected say(content: string) {
    this.#send({ type: "user", message: { role: "user", content } })
  }
  protected interrupt() {
    const request = { subtype: "interrupt" }
    this.#send({ type: "control_request", request_id: "stop", request })
  }
  protected read(json: Json, line: string) {
    const event = json as Json & Event
    if (event.type !== "rate_limit_event") this.lines.push(line)
    this.#reads[event.type]?.(event)
    return event.type !== "system" || event.subtype === "thinking_tokens"
  }

  readonly #reads: Readonly<Record<string, (event: Event) => void>> = {
    system: ({ subtype, ...event }) => {
      if (subtype === "background_tasks_changed") {
        const tasks = event.tasks ?? []
        this.post.world.background = tasks.flatMap((task) => task.task_id ?? [])
        const left = tasks.length
        this.#isWoken ||= left < this.#tasks
        this.#tasks = left
      }
      if (subtype !== "init") return
      // It sets to work, on a message or by itself when a background task has ended.
      this.#isWoken = false
      if (!this.stopping) this.goOn()
      const reason = misfit(event, this.post.skills)
      if (reason) this.fail(new Error(reason))
    },
    assistant: ({ message }) => {
      if (!message || message.model === "<synthetic>") return
      for (const block of blocks(message.content)) this.#did(block)
      this.asked(this.#made.add(message.id).size)
    },
    user: ({ message }) => {
      for (const { content } of blocks(message?.content))
        this.shown(textOf(content))
    },
    rate_limit_event: ({ rate_limit_info: info }) => {
      this.#limit =
        info?.status === "rejected"
          ? new Date((info.resetsAt ?? 0) * 1000)
          : undefined
    },
    control_request: ({ request_id, request = {} }) => {
      // Even now the CLI asks about some removals. T3 refuses those itself, and never puts them to its user.
      const message =
        request.decision_reason_type === "safetyCheck"
          ? `Claude Code's own safety check refused this command, not the user. It did not run. If the warning gives a safe way to write it, use that. Warning: ${request.decision_reason ?? ""}`
          : "The user did not answer."
      const response = { behavior: "deny", message }
      this.#send({
        type: "control_response",
        response: { subtype: "success", request_id, response },
      })
    },
    result: (event) => {
      this.used.price = event.total_cost_usd ?? 0
      this.used.tokens = tokens(event)
      if (event.is_error && !this.stopping) {
        // `subtype` says "success" even here.
        const reason = `${event.terminal_reason ?? "error"} ${String(event.api_error_status)}`
        this.fail(this.#limit ? new Limited(this.#limit) : new Error(reason))
        return
      }
      if (event.result) this.words.push(event.result)
      const { world } = this.post
      if (this.stopping || !world.waits()) this.finish()
      else if (this.#tasks > 0 && world.isWaiting) this.wait()
      else if (this.#tasks > 0) this.finishIn(TASKS)
      else if (this.#isWoken) this.finishIn(WAKE, false)
      else this.finish()
    },
  }

  #did({ text = "", thinking = "", name = "", input = {} }: Block) {
    this.said(text)
    this.said(thinking)
    // The world has its own record of T3's.
    if (name && !name.startsWith(`mcp__${T3}__`))
      this.called(
        name,
        input,
        name === "Bash" ? String(input.command) : undefined,
      )
  }
}

/** The options of a session as T3 starts one. */
const working = (sockets: string, effort: string) => {
  const server = {
    command: "socat",
    args: ["-", `UNIX-CONNECT:${sockets}/world.sock`],
  }
  return {
    "--effort": effort,
    "--mcp-config": JSON.stringify({ mcpServers: { [T3]: server } }),
    "--append-system-prompt-file": INSTRUCTIONS,
    // Without it there is no question tool, and asking in chat would pass by default.
    "--permission-prompt-tool": "stdio",
    // Allowed by name: a list of blocked ones lets in whatever the next version adds.
    "--tools": TOOLS,
  }
}
const ASKED = {
  "--effort": judgeEffort,
  "--system-prompt": "Answer what you are asked.",
  "--tools": "",
}

/** Why a session is not one that a real thread would have or, without skills, one that is only asked something. */
function misfit(
  { mcp_servers = [], tools = [], skills = [] }: Partial<Event>,
  expected: readonly string[] | undefined,
) {
  const own = tools.filter((name) => !name.startsWith("mcp__")).sort()
  if (own.join() !== (expected ? TOOLS : ""))
    return `Its tools are ${own.join()}`
  if (!expected) return undefined
  if (mcp_servers.find(({ name }) => name === T3)?.status !== "connected")
    return "T3 is not connected"
  const missing = expected.filter((skill) => !skills.includes(skill))
  return missing.length > 0 ? `No skill ${missing.join(", ")}` : undefined
}

const blocks = (content: string | readonly Block[] = []) =>
  typeof content === "string" ? [] : content
const textOf = (content: Block["content"] = ""): string =>
  typeof content === "string"
    ? content
    : content.map(({ text = "" }) => text).join("\n")

const tokens = ({ modelUsage = {} }: Event) =>
  Object.values(modelUsage)
    .flatMap((usage) => [
      usage.inputTokens,
      usage.outputTokens,
      usage.cacheReadInputTokens,
      usage.cacheCreationInputTokens,
    ])
    .reduce<number>((sum, count) => sum + Number(count ?? 0), 0)

export const claude: Driver = {
  program: PROGRAM,
  installed: (version) =>
    join(homedir(), ".local/share/claude/versions", version),
  signIn: ".claude/.credentials.json",
  ends: ({ claudeAiOauth }: { claudeAiOauth: { expiresAt: number } }) =>
    claudeAiOauth.expiresAt,
  // It has no command that renews its sign-in and asks no model.
  renewal: {
    env: ENV,
    args: [
      ...["-p", "--model", "haiku", "--tools", "", "--strict-mcp-config"],
      ...["--setting-sources", "project", "--no-session-persistence"],
      ...["--system-prompt", "Answer what you are asked.", "Say yes."],
    ],
  },
  mounts: { [INSTRUCTIONS]: t3Text("instructions.md") },
  sit: (post) => new ClaudeCode(post),
}
