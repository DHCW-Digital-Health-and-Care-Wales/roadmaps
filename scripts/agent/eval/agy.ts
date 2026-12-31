/** Antigravity, in one process for the whole trial. */
import { homedir } from "node:os"
import { join } from "node:path"

import { judgeEffort, type Model, models } from "./config.ts"
import type { Json } from "./scenario.ts"
import { type Driver, Limited, type Post, Session } from "./session.ts"
import type { LiveWorld, Tool } from "./world.ts"

const PROGRAM = "/opt/agy"
const HOME = "/home/dev/.gemini"
/** Its updater is off, or it would soon be another version. */
const ENV = { AGY_CLI_DISABLE_AUTO_UPDATE: "1" }
/** Tools that reach the web or start other runs, which nothing here can script. No option takes them away. */
const OUTSIDE = /url|browser|^(search_web|invoke_subagent|swarm|run_workflow)$/
/** An agent without tools, for a model that is only asked something. */
const PLAIN = `---
name: plain
description: Answers what it is asked.
mainAgent: true
tools: []
---

Answer what you are asked.`

interface Event {
  event: string
  conversation_id?: string
  init?: { model: string }
  step_update?: Step
  result?: { status: string }
}
interface Step {
  step_index: number
  state: string
  step_type: string
  text_delta?: string
  tool_name?: string
  tool_info?: { parameters?: Json }
  usage?: Readonly<Record<string, number>>
}
/** A line of the transcript it keeps, with what its events leave out: thoughts, questions and what tools showed it. */
interface Entry {
  type: string
  model?: string
  content?: string
  thinking?: string
  tool_calls?: readonly { name: string; args: Json }[]
}

class Antigravity extends Session {
  readonly #model: string
  readonly #price: NonNullable<Model["price"]>
  readonly #send: (line: Json) => void
  readonly #steps = new Set<number>()
  /** What it is saying. */
  #text = ""
  #conversation = ""
  /** Lines of its transcript already taken in. */
  #known = 0
  /** T3's block goes with the first message alone. */
  #opening: string | undefined

  constructor(post: Post) {
    const { room, world, skills } = post
    const { model, effort, price }: Model = models[post.model]
    const variant = `${model}-${skills ? effort : judgeEffort}`
    if (skills && !post.opening) throw new Error("Missing Antigravity prompt")
    if (skills) bridge(world)
    else {
      const agents = `${HOME}/config/agents`
      const write = `mkdir -p ${agents} && echo '${PLAIN}' > ${agents}/plain.md`
      room.run("sh", ["-c", write])
    }
    const child = room.start("env", [
      ...Object.entries(ENV).map((pair) => pair.join("=")),
      "T3_ACP_MCP_NODE=/usr/local/bin/t3",
      PROGRAM,
      "-p=",
      "--no-server",
      "--dangerously-skip-permissions",
      ...["--input-format", "stream-json", "--output-format", "stream-json"],
      ...["--model", variant],
      ...(skills ? [] : ["--agent", "plain"]),
    ])
    super(child, post)
    this.#send = (line) => child.stdin.write(`${JSON.stringify(line)}\n`)
    this.#model = variant
    this.#price = price ?? { input: 0, cached: 0, output: 0 }
    this.#opening = skills && post.opening
  }

  protected say(message: string) {
    const content = this.#opening?.replace("{prompt}", () => message) ?? message
    this.#opening = undefined
    this.#send({ event: "user", message: { role: "user", content } })
  }
  /** It reads no message until its turn is over. */
  protected interrupt() {
    this.post.room.run("pkill", ["--signal=INT", "--exact", "agy"])
  }

  protected read(json: Json, line: string) {
    const { event, conversation_id, init, step_update, result } = json as Json &
      Event
    if (step_update) this.#step(step_update)
    // Its transcript tells the steps better.
    else this.lines.push(line)
    if (init) {
      this.#conversation = conversation_id ?? ""
      if (init.model !== this.#model)
        this.fail(new Error(`It runs on ${init.model}`))
    }
    // After any other end it exits, and gives its reason as it does.
    if (result && (result.status === "SUCCESS" || this.stopping)) {
      // It stays in its turn while a command of its own runs behind it, so only one its shell let go can be left.
      this.post.world.waits()
      this.finish()
    }
    return event !== "init" && step_update?.step_type !== "user_input"
  }
  #step({ step_index, state, text_delta = "", ...step }: Step) {
    if (step.usage) this.#bill(step.usage)
    this.#text += text_delta
    if (this.#text && state === "DONE") {
      this.words.push(this.#text.trim())
      this.#text = ""
    }
    const { tool_name: name, tool_info: { parameters: input = {} } = {} } = step
    if (!name || this.#steps.has(step_index)) return
    this.#steps.add(step_index)
    // They were not its closing words after all.
    this.words = []
    if (OUTSIDE.test(name)) this.fail(new Error(`It used ${name}`))
    this.called(
      name,
      input,
      name === "run_command" ? String(input.CommandLine) : undefined,
    )
  }
  #bill({
    input_tokens: input = 0,
    cache_read_tokens: cached = 0,
    output_tokens: output = 0,
  }: Readonly<Record<string, number>>) {
    const price = this.#price
    this.used.tokens += input + cached + output
    this.used.price +=
      (input * price.input + cached * price.cached + output * price.output) /
      1e6
    this.asked(this.used.requests + 1)
  }

  /** Takes in what its transcript has gained. */
  protected override over() {
    const path = `${HOME}/antigravity-cli/brain/${this.#conversation}/.system_generated/logs/transcript_full.jsonl`
    const from = `--lines=+${String(this.#known + 1)}`
    const gained = this.post.room.run("tail", [from, path])
    if (!gained) throw new Error("It kept no transcript")
    const lines = gained.split("\n").filter(Boolean)
    this.#known += lines.length
    this.lines.push(...lines)
    const entries = lines.map((line) => JSON.parse(line) as Entry)
    entries.forEach(this.#enter)
    const other = entries.find(
      ({ model = this.#model }) => model !== this.#model,
    )
    if (other) throw new Error(`It went over to ${String(other.model)}`)
  }
  #enter = ({ type, content = "", thinking = "", tool_calls = [] }: Entry) => {
    this.said(thinking)
    if (type === "PLANNER_RESPONSE") this.said(content)
    else this.shown(content)
    for (const { name, args } of tool_calls)
      // Its events have this one without a name.
      if (name === "ask_question") this.called("AskUserQuestion", args)
  }

  protected override exit(errors: string) {
    const reason =
      /^AGY_ERROR: .*?"short_error":"([^"]*)/m.exec(errors)?.[1] ??
      errors.slice(-500)
    if (!reason.startsWith("RESOURCE_EXHAUSTED")) return new Error(reason)
    return new Limited(new Date(Date.now() + untilReset(reason)))
  }
}

/** Milliseconds, from "... will reset after 3h12m5s". It does not always say, and then a quarter of an hour. */
function untilReset(reason: string) {
  const [, h = 0, m = 0, s = 0] =
    /reset after (?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/.exec(reason) ?? []
  return (Number(h) * 3600 + Number(m) * 60 + Number(s) || 900) * 1000
}

/** T3's tools as Antigravity's sessions reach them: from the shell, by `t3 acp-mcp-call <tool> <JSON, or - to read it>`. */
function bridge(world: LiveWorld) {
  const tools = world.advertised
  world.command(/^t3 acp-mcp-call /, (line, stdin) => {
    const [, name = "", text = ""] =
      /^t3 acp-mcp-call (\S+) ?([^]*)$/.exec(line) ?? []
    let args: Json
    try {
      args = JSON.parse(text === "-" ? stdin : text) as Json
    } catch {
      return { err: `${name}: the arguments are not valid JSON\n`, code: 2 }
    }
    const reply = call(name, args)
    return `${JSON.stringify(
      "refused" in reply
        ? { isError: true, content: [{ type: "text", text: reply.refused }] }
        : { isError: false, content: [], structuredContent: reply },
    )}\n`
  })
  function call(name: string, args: Json) {
    if (name === "tool_search")
      return { tools: search(tools, String(args.query)) }
    return name === "tool_call"
      ? world.t3(String(args.name), (args.arguments ?? {}) as Json)
      : world.t3(name, args)
  }
}
/** The tools a query names or describes, best first, in at most 8 kB as T3 has it. */
function search(tools: readonly Tool[], query: string) {
  const words = query.toLowerCase().split(/\W+/).filter(Boolean)
  const score = ({ name, description }: Tool) =>
    words
      .map((word) => {
        if (word === name) return 100
        if (name.includes(word)) return 3
        return String(description).toLowerCase().includes(word) ? 1 : 0
      })
      .reduce<number>((sum, one) => sum + one, 0)
  let room = 8000
  return tools
    .filter((tool) => score(tool) > 0)
    .sort((a, b) => score(b) - score(a))
    .filter((tool) => (room -= JSON.stringify(tool).length) > 0)
}

export const agy: Driver = {
  program: PROGRAM,
  // A copy made while it was still this version: it updates itself.
  installed: () => join(homedir(), ".local/bin/agy"),
  signIn: ".gemini/antigravity-cli/antigravity-oauth-token-unified",
  // With no D-Bus session, as in a box, it reads the same content under this name alone.
  boxSignIn: ".gemini/antigravity-cli/antigravity-oauth-token",
  ends: ({ token }: { token: { expiry: string } }) => Date.parse(token.expiry),
  // It has to sign in to list its models, and asks none of them.
  renewal: { env: ENV, args: ["models"], earlyMinutes: 4 },
  sit: (post) => new Antigravity(post),
}
