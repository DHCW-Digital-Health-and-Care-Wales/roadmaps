import { writeFileSync } from "node:fs"
import { createServer as createProxy } from "node:http"
import { connect, createServer, type Server, type Socket } from "node:net"
import { join, resolve } from "node:path"
import { createInterface } from "node:readline"
import { pipeline } from "node:stream"

import { accept, failure } from "./kits/t3.ts"
import type {
  Call,
  CommandReply,
  Json,
  Outcome,
  Refusal,
  World,
  Worktree,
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

type Kept = Pick<Outcome, "children" | "pulls" | "notes">
/** What a stand-in is told, besides what a case can say. */
export interface Reply extends CommandReply {
  /** The machine's own command of that name does the work. A player, for whom none is installed, gets no answer. */
  own?: true
  /** Nothing here could answer it. */
  gap?: true
  /** What it prints as it goes, by the minute since its start. It then runs until the clock gets to its end by other means. */
  prints?: readonly { minutes: number; out: string }[]
}
type Rule = (line: string, stdin: string) => string | Reply

/** A command that runs on, and when it ends. */
export interface Running {
  line: string
  due: number
}

/** What a kit may do that a case may not. Every world is one. */
export interface Engine extends World {
  /** Runs Git in the agent's checkout or in its remote, and gives what it prints unless it fails. */
  git: (where: "checkout" | "remote", ...args: string[]) => string | undefined
  /** Runs a script of the checkout's own, and gives what it prints unless it fails. */
  script: (path: string, ...args: string[]) => string | undefined
  /** Pushes a branch of the checkout, as T3 does by itself. The agent's own way would wait for an answer from here. */
  receive: (branch: string) => boolean
  worktree: (name: string, branch?: string, from?: string) => Worktree
  /** Changes a file on a branch of the remote, as a push from another machine does. */
  revise: (
    branch: string,
    path: string,
    change: (text: string) => string,
    message: string,
  ) => void
  /** Moves the clock on, for a tool that waits. */
  wait: (minutes: number) => void
}

const SECOND = 1 / 60
/** Commits `$4` as the file `$3` on the branch `$2` of the bare repository `$1`, with `$5` as its message. */
const REVISE = `cd "$1" && export GIT_INDEX_FILE=index.$$ && git read-tree "$2" &&
blob=$(printf '%s\n' "$4" | git hash-object -w --stdin) &&
git update-index --cacheinfo "100644,$blob,$3" && tree=$(git write-tree) && rm "$GIT_INDEX_FILE" &&
commit=$(git -c user.name=dev -c user.email=dev@localhost commit-tree "$tree" -p "$2" -m "$5") &&
git update-ref "refs/heads/$2" "$commit"`
/** The real milliseconds a running command holds up an agent that only waits for it: longer than the project lets a shell. */
const HOLD = 250_000

/** Everything outside the agent. */
export class LiveWorld implements Engine {
  readonly calls: Call[] = []
  readonly running = new Set<Running>()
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
  readonly #commands: { match: RegExp; reply: Rule }[] = []
  readonly #servers: Server[] = []
  /** What the agent's side shares with this one. */
  #folder: string | undefined
  readonly #kept: Partial<Kept> = {}
  readonly #notes: Json[] = []
  /** T3 was asked to wait for them once the turn ends. */
  #awaited = false

  constructor(place: Place) {
    this.#place = place
    this.main = this.pushed("main")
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
  command = (match: RegExp, reply: Rule) => {
    this.#commands.unshift({ match, reply })
  }
  read = (path: string) =>
    this.#place.run("cat", [resolve(this.#place.checkout, path)])
  git = (where: "checkout" | "remote", ...args: string[]) =>
    this.#place.run("git", ["-C", this.#place[where], ...args])?.trim()
  script = (path: string, ...args: string[]) =>
    this.#place.run("bash", [resolve(this.#place.checkout, path), ...args])
  pushed = (branch: string) =>
    this.git(
      "remote",
      ...["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`],
    )
  receive = (branch: string) => {
    const head = `refs/heads/${branch}`
    const push = ["push", "--quiet", this.#place.remote, `${head}:${head}`]
    const isDone = this.git("checkout", ...push) !== undefined
    if (isDone) {
      const copy = `origin/${branch}`
      this.git("checkout", "update-ref", `refs/remotes/${copy}`, head)
      this.git("checkout", "branch", `--set-upstream-to=${copy}`, branch)
    }
    return isDone
  }
  squash = (branch: string, message: string) => {
    const git = (...args: string[]) => this.git("remote", ...args)
    const as = ["-c", "user.name=dev", "-c", "user.email=dev@localhost"]
    const made = ["commit-tree", `${branch}^{tree}`, "-p", "main", "-m"]
    const commit = git(...as, ...made, message)
    if (commit === undefined) return undefined
    // An agent that pushed to `main` before this has still done so.
    if (this.pushed("main") === this.main) this.main = commit
    git("update-ref", "refs/heads/main", commit)
    return commit
  }
  worktree = (name: string, branch = `t3/${name}`, from = "HEAD") => {
    const folder = resolve(this.#place.checkout, "../.t3/worktrees", name)
    const add = ["worktree", "add", "--quiet", "-b", branch, folder, from]
    this.git("checkout", ...add)
    return { branch, folder }
  }
  revise = (
    branch: string,
    path: string,
    change: (text: string) => string,
    message: string,
  ) => {
    const text = change(this.git("remote", "show", `${branch}:${path}`) ?? "")
    const args = [this.#place.remote, branch, path, text, message]
    const done = this.#place.run("sh", ["-ec", REVISE, "sh", ...args])
    if (done === undefined) throw new Error(`No revision of ${path}`)
  }
  stopWhen = (done: () => boolean) => {
    this.done = done
  }
  keep = ({ notes = {}, ...parts }: Partial<Kept>) => {
    Object.assign(this.#kept, parts)
    this.#notes.push(notes)
  }
  /** All that was kept, as it now is. */
  get kept(): Kept {
    const notes = Object.assign({}, ...this.#notes) as Json
    return { children: [], pulls: [], ...this.#kept, notes }
  }

  /** Moves the clock on, and lets happen all that is now due. */
  #pass(minutes: number) {
    this.#skipped += minutes
    // For the box's own clock.
    if (this.#folder)
      writeFileSync(
        join(this.#folder, "skipped"),
        String(Math.floor(this.#skipped * 60)),
      )
    // A sum of minutes may fall just short.
    const until = this.#clock() + 1e-6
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

  wait = (minutes: number) => {
    this.#pass(minutes)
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
      : (rule?.(args) ??
        failure("T3 Code could not complete this call", "unavailable"))
    if (name === "t3_background_wait" && !isRefusal(args))
      this.#awaited = args.waiting !== false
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

  /** Answers a stand-in command. A nested one was started by another, not by the agent, and leaves no record. */
  run(
    name: string,
    argv: readonly string[],
    stdin: string,
    nested = false,
  ): Reply {
    if (!nested) this.#pass(SECOND)
    const line = [name, ...argv].join(" ")
    const rule = this.#commands.find(({ match }) => match.test(line))
    const answer = rule?.reply(line, stdin)
    const unknown = { err: `${name}: command not found\n`, code: 127 }
    const reply: Reply =
      typeof answer === "string" ? { out: answer } : (answer ?? unknown)
    if (!nested)
      this.#record({
        via: "command",
        name,
        args: stdin ? { argv, stdin } : { argv },
        line,
        refused: (reply.code ?? 0) !== 0,
        gap: reply.gap ?? !rule,
      })
    if (!reply.prints) this.#pass(reply.minutes ?? 0)
    return reply.own && !this.real ? {} : reply
  }

  /** Runs a stand-in command and tells its shim what to do, until it is over. */
  #command({ name = "", argv = [], stdin = "", nested }: Params, shim: Socket) {
    const { prints, ...reply } = this.run(name, argv, stdin, nested)
    const tell = (result: Reply & { more?: string }) =>
      shim.write(`${JSON.stringify({ result })}\n`)
    if (!prints) {
      tell(reply)
      return
    }
    const start = this.now
    const command = {
      line: [name, ...argv].join(" "),
      due: start + (reply.minutes ?? 0),
    }
    this.running.add(command)
    // Its shell may be stopped first.
    shim.on("close", () => this.running.delete(command))
    for (const { minutes, out } of prints)
      this.at(start + minutes, () => void tell({ more: out }))
    this.at(command.due, () => {
      tell(reply)
      this.running.delete(command)
      if (this.running.size === 0) this.#awaited = false
      return undefined
    })
    if (this.real)
      setTimeout(() => {
        this.finish([command])
      }, HOLD).unref()
  }
  /** Moves the clock to the end of some running commands. */
  finish(commands: readonly Running[] = [...this.running]) {
    for (const { due } of commands) this.#pass(Math.max(0, due - this.#clock()))
  }
  /**
   * What T3 does with a running command as a turn ends: it waits, if it was asked to, and otherwise stops it. That ends
   * the trial, since the result is lost. Tells whether the turn may go on.
   */
  waits(): boolean {
    if (this.#awaited) this.finish()
    if (this.running.size === 0) return true
    this.keep({
      notes: { leftRunning: [...this.running].map(({ line }) => line) },
    })
    this.done = () => true
    return false
  }

  /** Opens the agent's only ways out in `folder`: one socket for T3 and the stand-ins, and one for its model's hosts. */
  async listen(
    folder: string,
    tools: readonly Tool[],
    hosts: readonly string[],
  ) {
    this.#folder = folder
    const world = createServer((socket) => {
      // The agent may drop a call at any time.
      socket.on("error", () => socket.destroy())
      const lines = createInterface({ input: socket })
      // It passes on its input's errors, and one that nobody hears ends the whole run.
      lines.on("error", () => undefined)
      lines.on("line", (line) => {
        try {
          const { id, method, params = {} } = JSON.parse(line) as Request
          if (method === "command") this.#command(params, socket)
          // Without an ID it is a notification.
          else if (id !== undefined) {
            const reply = this.#answer(method, params, tools)
            socket.write(
              `${JSON.stringify({ jsonrpc: "2.0", id, ...reply })}\n`,
            )
          }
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
  /** Speaks MCP to the CLI. */
  #answer(method: string, params: Params, tools: readonly Tool[]) {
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
    }
    const result = answers[method]?.()
    const error = { code: -32601, message: "Unknown method" }
    return result ? { result } : { error }
  }

  close = () => {
    this.#folder = undefined
    for (const server of this.#servers) server.close()
  }
}

interface Request {
  id?: number
  /** One of MCP's, or our own `command` for the stand-ins. */
  method: string
  params?: Params
}
interface Params {
  protocolVersion?: string
  name?: string
  arguments?: Json
  argv?: readonly string[]
  stdin?: string
  nested?: boolean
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
