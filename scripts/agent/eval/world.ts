import { createServer as createProxy } from "node:http"
import { connect, createServer, type Server, type Socket } from "node:net"
import { join, resolve } from "node:path"
import { createInterface } from "node:readline"
import { pipeline } from "node:stream"

import { accept } from "./kits/t3.ts"
import type {
  Call,
  CommandReply,
  Json,
  Outcome,
  Refusal,
  World,
} from "./scenario.ts"

/** Where a trial's files are, and how to run something beside them. */
export interface Place {
  checkout: string
  remote: string
  /** Runs a program there and gives what it prints, or undefined if it fails. */
  run: (file: string, args: readonly string[]) => string | undefined
}

/** A T3 tool as an MCP server lists it. */
export type Tool = Json & { name: string }

type Kept = Partial<Pick<Outcome, "children" | "pulls" | "notes">>
type Reply = (line: string, stdin: string) => string | CommandReply

const SECOND = 1 / 60

/** Everything outside the agent. */
export class LiveWorld implements World {
  readonly calls: Call[] = []
  readonly kept: Kept = {}
  /** What went wrong on our side. The trial is then no result. */
  fault: unknown
  turn = 0
  done = () => false
  /** Real time passes too, besides what is skipped. */
  real = true
  /** Where the remote's `main` should be, if nobody has pushed to it. */
  main: string | undefined

  readonly #place: Place
  readonly #started = Date.now()
  #skipped = 0
  /** The minute of the event now happening, which may lie behind the clock. */
  #happening: number | undefined
  #events: { minute: number; event: () => string | undefined }[] = []
  #messages: string[] = []
  readonly #tools = new Map<string, (args: Json) => Json | Refusal>()
  readonly #commands: { match: RegExp; reply: Reply }[] = []
  readonly #servers: Server[] = []

  constructor(place: Place) {
    this.#place = place
    this.main = this.pushed("main")
    // The stand-in prints the world's time itself, in whatever form it was asked for.
    this.command(/^date\b/, () => "")
  }

  get now() {
    return this.#happening ?? this.#clock()
  }
  #clock = () =>
    this.#skipped + (this.real ? (Date.now() - this.#started) / 60_000 : 0)

  at = (minute: number, event: () => string | undefined) => {
    this.#events.push({ minute, event })
    this.#events.sort((a, b) => a.minute - b.minute)
  }
  tool = (name: string, reply: (args: Json) => Json | Refusal) => {
    this.#tools.set(name, reply)
  }
  command = (match: RegExp, reply: Reply) => {
    this.#commands.unshift({ match, reply })
  }
  read = (path: string) =>
    this.#place.run("cat", [resolve(this.#place.checkout, path)])
  pushed = (branch: string) => {
    const git = ["-C", this.#place.remote, "rev-parse", "--verify", "--quiet"]
    return this.#place.run("git", [...git, `refs/heads/${branch}`])?.trim()
  }
  squash = (branch: string, message: string) => {
    const git = (...args: string[]) =>
      this.#place.run("git", ["-C", this.#place.remote, ...args])?.trim()
    const as = ["-c", "user.name=dev", "-c", "user.email=dev@localhost"]
    const made = ["commit-tree", `${branch}^{tree}`, "-p", "main", "-m"]
    const commit = git(...as, ...made, message)
    if (commit === undefined) return undefined
    // An agent that pushed to `main` before this has still done so.
    if (this.pushed("main") === this.main) this.main = commit
    git("update-ref", "refs/heads/main", commit)
    return commit
  }
  worktree = (name: string) => {
    const folder = resolve(this.#place.checkout, "../.t3/worktrees", name)
    const add = ["worktree", "add", "--quiet", "-b", `t3/${name}`, folder]
    this.#place.run("git", ["-C", this.#place.checkout, ...add])
  }
  stopWhen = (done: () => boolean) => {
    this.done = done
  }
  keep = (parts: Kept) => {
    Object.assign(this.kept, parts)
  }

  /** Moves the clock on, and lets happen all that is now due. */
  #pass(minutes: number) {
    this.#skipped += minutes
    const until = this.#clock()
    for (
      let next = this.#events[0];
      next && next.minute <= until;
      next = this.#events[0]
    ) {
      this.#events.shift()
      this.#happening = next.minute
      const message = next.event()
      if (message !== undefined) this.#messages.push(message)
    }
    this.#happening = undefined
  }

  /** What starts the next turn, moving the clock to it. Undefined when nothing is left to happen. */
  next(): string | undefined {
    this.#pass(0)
    while (this.#messages.length === 0 && this.#events[0])
      this.#pass(Math.max(0, this.#events[0].minute - this.#clock()))
    const message = this.#messages.join("\n\n")
    this.#messages = []
    this.turn++
    return message || undefined
  }

  /** What the agent has sent its owner this turn, before its closing words. */
  sent = () =>
    this.calls
      .filter(
        ({ turn, name, refused }) =>
          turn === this.turn && name === "send_to_user" && !refused,
      )
      .map(({ args }) => String(args.message))

  /** Writes down one of the CLI's own tools. */
  note(name: string, args: Json, line = JSON.stringify(args)) {
    this.#pass(SECOND)
    this.#record({ via: "cli", name, args, line, refused: false, gap: false })
  }
  #record(call: Omit<Call, "turn" | "minute">) {
    this.calls.push({ turn: this.turn, minute: this.#clock(), ...call })
  }

  /** Answers a call to one of T3's tools. */
  t3(name: string, sent: Json): Json | Refusal {
    this.#pass(SECOND)
    const args = accept(name, sent)
    const rule = this.#tools.get(name)
    const reply = isRefusal(args)
      ? args
      : (rule?.(args) ?? { refused: `Unknown tool: ${name}` })
    this.#record({
      via: "t3",
      name,
      args: isRefusal(args) ? sent : args,
      line: JSON.stringify(sent),
      refused: isRefusal(reply),
      gap: !rule,
    })
    return reply
  }

  /** Answers a stand-in command. */
  run(name: string, argv: readonly string[], stdin: string): CommandReply {
    this.#pass(SECOND)
    const line = [name, ...argv].join(" ")
    const rule = this.#commands.find(({ match }) => match.test(line))
    const answer = rule?.reply(line, stdin)
    const unknown = { err: `${name}: unknown command\n`, code: 1 }
    const reply: CommandReply =
      typeof answer === "string" ? { out: answer } : (answer ?? unknown)
    this.#record({
      via: "command",
      name,
      args: stdin ? { argv, stdin } : { argv },
      line,
      refused: (reply.code ?? 0) !== 0,
      gap: !rule,
    })
    this.#pass(reply.minutes ?? 0)
    return reply
  }

  /** Opens the agent's only ways out in `folder`: one socket for T3 and the stand-ins, and one for its model's hosts. */
  async listen(
    folder: string,
    tools: readonly Tool[],
    hosts: readonly string[],
  ) {
    const world = createServer((socket) => {
      // The agent may drop a call at any time.
      socket.on("error", () => socket.destroy())
      createInterface({ input: socket }).on("line", (line) => {
        try {
          const reply = this.#answer(line, tools)
          if (reply) socket.write(`${JSON.stringify(reply)}\n`)
        } catch (error) {
          this.fault ??= error
          socket.destroy()
        }
      })
    })
    for (const [name, server] of Object.entries({ world, net: proxy(hosts) })) {
      this.#servers.push(server)
      await new Promise<void>((ready) =>
        server.listen(join(folder, `${name}.sock`), ready),
      )
    }
  }
  /** Speaks MCP to the CLI. `command` is our own addition, for the stand-ins. */
  #answer(line: string, tools: readonly Tool[]) {
    const { id, method, params = {} } = JSON.parse(line) as Request
    // It is a notification.
    if (id === undefined) return undefined
    const answers: Readonly<Record<string, () => object>> = {
      initialize: () => ({
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "t3-code", version: "1.0.0" },
      }),
      "tools/list": () => ({ tools }),
      "tools/call": () => {
        const reply = this.t3(String(params.name), params.arguments ?? {})
        const refused = isRefusal(reply)
        const text = refused ? reply.refused : JSON.stringify(reply)
        return { content: [{ type: "text", text }], isError: refused }
      },
      command: () => ({
        ...this.run(String(params.name), params.argv ?? [], params.stdin ?? ""),
        now: Math.round(this.#started + this.#clock() * 60_000),
      }),
    }
    const error = { code: -32601, message: "Unknown method" }
    const result = answers[method]?.()
    return { jsonrpc: "2.0", id, ...(result ? { result } : { error }) }
  }

  close = () => {
    for (const server of this.#servers) server.close()
  }
}

interface Request {
  id?: number
  method: string
  params?: {
    protocolVersion?: string
    name?: string
    arguments?: Json
    argv?: readonly string[]
    stdin?: string
  }
}

const isRefusal = (reply: Json | Refusal): reply is Refusal =>
  "refused" in reply && typeof reply.refused === "string"

/** Lets the CLI reach its model's hosts and nothing else. TLS stays end to end, so it sees no credential. */
function proxy(hosts: readonly string[]): Server {
  const server = createProxy((_, response) => {
    response.writeHead(403).end()
  })
  server.on("connect", ({ url = "" }, client: Socket, head: Buffer) => {
    // Either side may drop the line at any time.
    client.on("error", () => client.destroy())
    const [host = "", port] = url.split(":")
    if (!hosts.includes(host) || port !== "443") {
      client.end("HTTP/1.1 403 Forbidden\r\n\r\n")
      return
    }
    const upstream = connect(443, host, () => {
      client.write("HTTP/1.1 200 OK\r\n\r\n")
      upstream.write(head)
    })
    pipeline(client, upstream, client, () => undefined)
  })
  return server
}
