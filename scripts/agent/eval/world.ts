import { closeSync, constants, openSync, writeSync } from "node:fs"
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
  /** The jq filter that the stand-in is to put what it prints through. */
  filter?: string
}
type Rule = (
  line: string,
  stdin: string,
  argv: readonly string[],
) => string | Reply

/** What a kit may do that a case may not. Every world is one. */
export interface Engine extends World {
  /** Runs Git in the agent's checkout or in its remote, and gives what it prints unless it fails. */
  git: (where: "checkout" | "remote", ...args: string[]) => string | undefined
  /** Runs a script of the checkout's own, and gives all it prints and its exit code. */
  script: (path: string, ...args: string[]) => { out: string; code: number }
  /** Checks out the agent's head once more, as T3 does. Undefined where the agent has left something in its way. */
  checkOut: (name: string) => Worktree | undefined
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
git update-index --add --cacheinfo "100644,$blob,$3" && tree=$(git write-tree) && rm "$GIT_INDEX_FILE" &&
commit=$(git -c user.name=dev -c user.email=dev@localhost commit-tree "$tree" -p "$2" -m "$5") &&
git update-ref "refs/heads/$2" "$commit"`

/** Runs the script `$1` with what follows it, then prints its exit code on a line of its own. */
const SCRIPT = 'bash "$@" 2>&1; printf "\\n%s\\n" "$?"'

interface Event {
  minute: number
  event: () => string | undefined
}

/** Everything outside the agent. */
export class LiveWorld implements Engine {
  readonly calls: Call[] = []
  /** What went wrong on our side. The trial is then no result. */
  fault: unknown
  turn = 0
  done = () => false
  /** Real time passes too, besides what is skipped. */
  real = true
  /** Where the remote's `main` should be, or undefined once the agent has pushed to it, even if it has put that right. */
  main: string | undefined

  readonly #place: Place
  readonly #started = Date.now()
  #skipped = 0
  /** The minute of the event now happening, which may lie behind the clock. */
  #happening: number | undefined
  #events: Event[] = []
  #messages: string[] = []
  readonly #tools = new Map<string, (args: Json) => Json | Refusal>()
  readonly #commands: { match: RegExp; reply: Rule }[] = []
  readonly #servers: Server[] = []
  /** The open file of the seconds skipped, for the box's own clock. */
  #clockFile: number | undefined
  readonly #kept: Partial<Kept> = {}
  readonly #notes: Json[] = []

  constructor(place: Place) {
    this.#place = place
    this.main = this.pushed("main")
  }

  get now() {
    return this.#happening ?? this.#clock()
  }
  #clock = () =>
    this.#skipped + (this.real ? (Date.now() - this.#started) / 60_000 : 0)

  at = (minute: number, event: Event["event"]) => {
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
  script = (path: string, ...args: string[]) => {
    const file = resolve(this.#place.checkout, path)
    const printed = this.#place.run("bash", [
      "-c",
      SCRIPT,
      "bash",
      file,
      ...args,
    ])
    const [, out = "", code = "1"] =
      /^(.*)\n(\d+)\n$/s.exec(printed ?? "") ?? []
    return { out, code: Number(code) }
  }
  pushed = (branch: string) =>
    this.git(
      "remote",
      ...["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`],
    )
  /** Changes the remote's `main`, which then is where it should be unless the agent had pushed to it. */
  #moveMain<Done>(move: () => Done) {
    this.#watchMain()
    const done = move()
    if (this.main !== undefined) this.main = this.pushed("main")
    return done
  }
  #watchMain() {
    if (this.pushed("main") !== this.main) this.main = undefined
  }
  squash = (branch: string, message: string) => {
    const git = (...args: string[]) => this.git("remote", ...args)
    const as = ["-c", "user.name=dev", "-c", "user.email=dev@localhost"]
    const made = ["commit-tree", `${branch}^{tree}`, "-p", "main", "-m"]
    const commit = git(...as, ...made, message)
    if (commit !== undefined)
      this.#moveMain(() => git("update-ref", "refs/heads/main", commit))
    return commit
  }
  checkOut = (name: string) => {
    const folder = resolve(this.#place.checkout, "../.t3/worktrees", name)
    const branch = `t3/${name}`
    const add = ["worktree", "add", "--quiet", "-b", branch, folder]
    return this.git("checkout", ...add) === undefined
      ? undefined
      : { branch, folder }
  }
  revise = (
    branch: string,
    path: string,
    change: (text: string) => string,
    message: string,
  ) => {
    const text = change(this.git("remote", "show", `${branch}:${path}`) ?? "")
    const args = [this.#place.remote, branch, path, text, message]
    const done = this.#moveMain(() =>
      this.#place.run("sh", ["-ec", REVISE, "sh", ...args]),
    )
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
    if (this.#clockFile !== undefined)
      writeSync(this.#clockFile, String(Math.floor(this.#skipped * 60)), 0)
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
    // The remote tells of each push once it is done.
    if (name === "ssh") this.#watchMain()
    const answer = rule?.reply(line, stdin, argv)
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
    this.#pass(reply.minutes ?? 0)
    return reply.own && !this.real ? {} : reply
  }

  /** Opens the agent's only ways out in `folder`: one socket for T3 and the stand-ins, and one for its model's hosts. */
  async listen(
    folder: string,
    tools: readonly Tool[],
    hosts: readonly string[],
  ) {
    // Opened before the agent is there, and never by name again, since it could put a link in its place.
    this.#clockFile = openSync(
      join(folder, "skipped"),
      constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW,
    )
    const world = createServer((socket) => {
      // The agent may drop a call at any time.
      socket.on("error", () => socket.destroy())
      const lines = createInterface({ input: socket })
      // It passes on its input's errors, and one that nobody hears ends the whole run.
      lines.on("error", () => undefined)
      lines.on("line", (line) => {
        try {
          const { id, method, params = {} } = JSON.parse(line) as Request
          if (method === "command") {
            const { name = "", argv = [], stdin = "", nested } = params
            const result = this.run(name, argv, stdin, nested)
            socket.write(`${JSON.stringify({ result })}\n`)
          }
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
    if (this.#clockFile !== undefined) closeSync(this.#clockFile)
    this.#clockFile = undefined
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
