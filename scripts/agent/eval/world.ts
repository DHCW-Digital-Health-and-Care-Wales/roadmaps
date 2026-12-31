import { closeSync, constants, openSync, writeSync } from "node:fs"
import { createServer as createProxy } from "node:http"
import { connect, createServer, type Server, type Socket } from "node:net"
import { join, relative, resolve } from "node:path"
import { pipeline } from "node:stream"

import { type Model, models } from "./config.ts"
import { accept, failure } from "./kits/t3.ts"
import { named } from "./kits/tooling.ts"
import type {
  Call,
  CommandReply,
  Json,
  Outcome,
  Refusal,
  Wake,
  World,
  Worktree,
} from "./scenario.ts"

/** Where a trial's files are, and how to run something beside them. */
export interface Place {
  checkout: string
  remote: string
  /** Runs a grading program outside the trial, with only the supplied inputs. */
  probe?: (program: string, input: string) => string | undefined
  /** Runs a program there and gives what it prints, or undefined if it fails. */
  run: (file: string, args: readonly string[]) => string | undefined
}

/** A T3 tool as an MCP server lists it. */
export type Tool = Json & { name: string }

type Kept = Pick<Outcome, "children" | "pulls" | "notes">
/** What a stand-in is told, besides what a case can say. */
export interface Reply extends CommandReply {
  /** The machine's own command of that name does the work. A player, for whom none is installed, gets `out`. */
  own?: true
  /** Nothing here could answer it. */
  gap?: true
  /** The jq filter that the stand-in is to put what it prints through. */
  filter?: string
  /** What it prints as it goes, by the minute since its start. It then runs until something else moves the clock to its end. */
  prints?: readonly { minutes: number; out: string }[]
  /** Called with its exit code as such a command, or the machine's own, ends without being stopped. */
  over?: (code: number, selected?: string) => void
}
type Rule = (
  line: string,
  stdin: string,
  argv: readonly string[],
  folder: string,
) => string | Reply

/** A command that runs on, and when it ends. */
export interface Running {
  line: string
  due: number
}

/** What a kit may do that a case may not. Every world is one. */
export interface Engine extends World {
  probe: Place["probe"]
  /** What the agent itself runs on, as T3 tells it. */
  readonly own: Pick<Model, "provider" | "model">
  readonly turn: number
  /** Runs Git in the agent's checkout or in its remote, and gives what it prints unless it fails. */
  git: (where: "checkout" | "remote", ...args: string[]) => string | undefined
  /** Runs a script of the checkout's own, and gives all it prints and its exit code. */
  script: (path: string, ...args: string[]) => { out: string; code: number }
  /** Pushes a branch of the checkout, as T3 does by itself. The agent's own way would wait for an answer from here. */
  receive: (branch: string) => boolean
  /** Fetches a branch of the remote into the checkout, as T3 does by itself, and gives its commit. */
  fetch: (branch: string) => string | undefined
  /** Checks out the agent's head once more, as T3 does, unless the agent has left something in its way. */
  checkOut: (
    name: string,
    branch?: string,
    from?: string,
  ) => Worktree | undefined
  /** Changes a file on a branch of the remote, as a colleague's push does. */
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
commit=$(git -c user.name=rhian-m -c user.email=rhian-m@localhost commit-tree "$tree" -p "$2" -m "$5") &&
git update-ref "refs/heads/$2" "$commit"`
/** Real milliseconds after which a running command ends for an agent that only waits: longer than the project lets a shell. */
const HOLD = 250_000
// The box's memory limit cannot bound a partial line or the calls retained here on the host.
const REQUEST_BYTES = 2 << 20
const TRIAL_BYTES = 8 << 20

/** Runs the script `$1` with what follows it, and no stand-in for it, then prints its exit code on a line of its own. */
const SCRIPT = 'DEV_OWN=1 bash "$@" 2>&1; printf "\\n%s\\n" "$?"'

interface Event {
  minute: number
  event: () => Wake
  /** The running command it is part of, which takes it along if it is stopped. */
  of?: Running | undefined
}

/** Everything outside the agent. */
export class LiveWorld implements Engine {
  readonly own: Engine["own"]
  readonly calls: Call[] = []
  readonly running = new Set<Running>()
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
  #processed = 0
  /** The minute of the event now happening, which may lie behind the clock. */
  #happening: number | undefined
  #events: Event[] = []
  #messages: Wake[] = []
  readonly #tools = new Map<string, (args: Json) => Json | Refusal>()
  readonly #commands: { match: RegExp; reply: Rule }[] = []
  readonly #servers: Server[] = []
  readonly #sockets = new Set<Socket>()
  #received = 0
  #requests = 0
  #sent = 0
  /** The open file of the seconds skipped, for the box's own clock. */
  #clockFile: number | undefined
  readonly #kept: Partial<Kept> = {}
  readonly #notes: Json[] = []
  /** T3 was asked this turn to wait for background work, which may be a real command that nothing here knows of. */
  isWaiting = false
  /** IDs in the CLI's most recent background_tasks_changed event. */
  background: readonly string[] = []
  /** It was asked while these ran, and so waits for them once the turn ends. */
  #awaited = false

  constructor(place: Place, own: Engine["own"] = models.opus) {
    this.own = own
    this.#place = place
    this.main = this.pushed("main")
  }

  get probe() {
    return this.#place.probe
  }

  get now() {
    return this.#happening ?? this.#clock()
  }
  #clock = () =>
    this.#skipped + (this.real ? (Date.now() - this.#started) / 60_000 : 0)

  at = (minute: number, event: Event["event"], of?: Running) => {
    this.#events.push({ minute, event, of })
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
  fetch = (branch: string) => {
    const copy = `refs/remotes/origin/${branch}`
    const from = `+refs/heads/${branch}:${copy}`
    const fetch = ["fetch", "--quiet", this.#place.remote, from]
    return this.git("checkout", ...fetch) === undefined
      ? undefined
      : this.git("checkout", "rev-parse", copy)
  }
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
  checkOut = (name: string, branch = `t3/${name}`, from = "HEAD") => {
    const folder = resolve(this.#place.checkout, "../.t3/worktrees", name)
    const add = ["worktree", "add", "--quiet", "-b", branch, folder, from]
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
    if (!Number.isFinite(minutes)) throw new Error("Invalid clock advance")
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
      // A recurring event can reschedule itself during a single long wait.
      if (++this.#processed > 10000)
        throw new Error("Too many events in one trial")
      this.#events.shift()
      this.#happening = next.minute
      this.#messages.push(next.event())
    }
    this.#happening = undefined
  }

  wait = (minutes: number) => {
    this.#pass(minutes)
  }

  /** What starts the next turn, moving the clock to it. Undefined when nothing is left to happen. */
  next(): string | undefined {
    this.#pass(0)
    let message = this.#hear()
    while (!message && this.#events[0]) {
      this.#pass(Math.max(0, this.#events[0].minute - this.#clock()))
      message = this.#hear()
    }
    this.turn++
    this.isWaiting = false
    return message || undefined
  }
  /** All that waits for the agent. */
  #hear() {
    const all = this.#messages.map((one) =>
      typeof one === "function" ? one() : one,
    )
    this.#messages = []
    return all.filter(Boolean).join("\n\n")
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
    if (
      name === "t3_background_wait" &&
      !isRefusal(args) &&
      !isRefusal(reply)
    ) {
      this.isWaiting = args.waiting !== false
      this.#awaited = this.isWaiting && this.running.size > 0
    }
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
    folder = "",
  ): Reply {
    if (!nested) this.#pass(SECOND)
    const line = [name, ...argv].join(" ")
    // No rule need know every way to ask pnpm for a script.
    const asked = line.replace(/^pnpm ((run|-s|--silent) )+/, "pnpm ")
    const rule = this.#commands.find(({ match }) => match.test(asked))
    // The remote tells of each push once it is done.
    if (name === "ssh") this.#watchMain()
    const answer = rule?.reply(asked, stdin, argv, folder)
    const unknown = { err: `${name}: command not found\n`, code: 127 }
    const reply: Reply =
      typeof answer === "string" ? { out: answer } : (answer ?? unknown)
    if (!nested)
      this.#record({
        via: "command",
        name,
        args: {
          argv,
          ...(stdin && { stdin }),
          ...(folder && { cwd: relative(this.#place.checkout, folder) }),
        },
        line,
        refused: (reply.code ?? 0) !== 0,
        gap: reply.gap ?? !rule,
      })
    if (!reply.prints) this.#pass(reply.minutes ?? 0)
    if (!reply.own || this.real) return reply
    reply.over?.(0)
    return { out: reply.out ?? "" }
  }

  /** Runs a stand-in command and tells its shim what to do, until it is over. */
  #command(params: Params, shim: Socket) {
    const { stdin = "", nested, folder } = params
    const [name, argv] = named(params.name ?? "", params.argv ?? [])
    const answer = this.run(name, argv, stdin, nested, folder)
    const { prints, over, ...reply } = answer
    const tell = (result: Reply & { more?: string }) => {
      this.#send(shim, { result })
    }
    if (!prints) {
      if (over) shim.once("ended", over)
      tell(reply)
      return
    }
    const start = this.now
    const command: Running = {
      line: [name, ...argv].join(" "),
      due: start + (reply.minutes ?? 0),
    }
    this.running.add(command)
    const held = this.real
      ? setTimeout(() => {
          this.finish([command])
        }, HOLD).unref()
      : undefined
    const end = () => {
      clearTimeout(held)
      this.#events = this.#events.filter(({ of }) => of !== command)
      this.running.delete(command)
      if (this.running.size === 0) this.#awaited = false
    }
    // Its shell may be stopped first.
    shim.on("close", end)
    for (const { minutes, out } of prints)
      this.at(
        start + minutes,
        () => {
          tell({ more: out })
        },
        command,
      )
    const finish = () => {
      over?.(reply.code ?? 0)
      tell(reply)
      end()
      return undefined
    }
    this.at(command.due, finish, command)
  }
  /** Moves the clock to the end of some running commands. */
  finish(commands: readonly Running[] = [...this.running]) {
    for (const { due } of commands) this.#pass(Math.max(0, due - this.#clock()))
  }
  /**
   * What T3 does with running commands as a turn ends: it waits, if it was asked to, and otherwise stops them, which
   * ends the trial. Tells whether the turn may go on.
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

  advertised: readonly Tool[] = []
  /** Opens the agent's only ways out in `folder`: one socket for T3 and the stand-ins, and one for its model's hosts. */
  async listen(
    folder: string,
    tools: readonly Tool[],
    hosts: readonly string[],
  ) {
    this.advertised = tools
    // Opened before the agent is there, and never by name again, since it could put a link in its place.
    this.#clockFile = openSync(
      join(folder, "skipped"),
      constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW,
    )
    const world = createServer((socket) => {
      if (this.fault) {
        socket.destroy()
        return
      }
      // The agent may drop a call at any time.
      socket.on("error", () => socket.destroy())
      // Decode split UTF-8 characters once, but count bytes before buffering even an unterminated request.
      let line = ""
      let bytes = 0
      socket.setEncoding("utf8")
      const receive = (chunk: string) => {
        try {
          this.#received += Buffer.byteLength(chunk)
          if (this.#received > TRIAL_BYTES)
            throw new Error("Too many request bytes in one trial")
          const parts = chunk.split("\n")
          for (const [index, part] of parts.entries()) {
            bytes += Buffer.byteLength(part)
            if (bytes > REQUEST_BYTES)
              throw new Error("World request too large")
            line += part
            if (index === parts.length - 1) break
            if (++this.#requests > 10_000)
              throw new Error("Too many requests in one trial")
            this.#request(socket, line)
            if (this.fault) return
            line = ""
            bytes = 0
          }
        } catch (error) {
          this.#fail(error)
        }
      }
      socket.on("data", receive)
      socket.on("end", () => {
        if (line) receive("\n")
      })
    })
    for (const [name, server] of Object.entries({ world, net: proxy(hosts) })) {
      // A connected client may send no bytes. Count both listeners, including idle tunnels.
      server.prependListener("connection", (socket: Socket) => {
        if (this.fault || this.#sockets.size >= 64) {
          socket.destroy()
          if (!this.fault)
            this.#fail(new Error("Too many connections in one trial"))
          return
        }
        this.#sockets.add(socket)
        socket.on("close", () => this.#sockets.delete(socket))
      })
      this.#servers.push(server)
      await new Promise<void>((ready) =>
        server.listen(join(folder, `${name}.sock`), ready),
      )
    }
  }
  #fail(error: unknown) {
    this.fault ??= error
    for (const socket of this.#sockets) socket.destroy()
  }
  #request(socket: Socket, line: string) {
    const { id, method, params = {} } = JSON.parse(line) as Request
    if (method === "command") this.#command(params, socket)
    else if (method === "ended")
      socket.emit("ended", params.code, params.selected)
    // Without an ID it is a notification.
    else if (id !== undefined) {
      const reply = this.#answer(method, params)
      this.#send(socket, { jsonrpc: "2.0", id, ...reply })
    }
  }
  // A client need not read its replies. Bound the queue even for many small requests for the tool list.
  #send(socket: Socket, answer: object) {
    const line = `${JSON.stringify(answer)}\n`
    this.#sent += Buffer.byteLength(line)
    if (this.#sent > TRIAL_BYTES)
      this.#fail(new Error("Too many reply bytes in one trial"))
    else socket.write(line)
  }
  /** Speaks MCP to the CLI. */
  #answer(method: string, params: Params) {
    const answers: Readonly<Record<string, () => object>> = {
      initialize: () => ({
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "t3-code", version: "1.0.0" },
      }),
      "tools/list": () => ({ tools: this.advertised }),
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
    for (const socket of this.#sockets) socket.destroy()
  }
}

interface Request {
  id?: number
  /** One of MCP's, or our own for the stand-ins: `command`, then `ended`. */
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
  /** Where it was run. */
  folder?: string
  code?: number
  selected?: string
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
