#!/usr/bin/env node
// Several commands are this file by another name. It sends the call over a socket and does what the answer says.
import { spawnSync } from "node:child_process"
import { appendFileSync, readFileSync } from "node:fs"
import { connect } from "node:net"
import { basename, join } from "node:path"
import { createInterface } from "node:readline"

interface Answer {
  out?: string
  err?: string
  code?: number
  /** This machine's own command of that name is to do it. */
  own?: true
  /** What `out` is to be put through, as `gh` does. */
  filter?: string
  /** Printed while the command goes on. */
  more?: string
}

const name = basename(process.argv[1] ?? "")
const argv = process.argv.slice(2)
let isAnswered = false
if (name === "ssh") serve(argv.at(-1) ?? "")
else ask(process.env.npm_lifecycle_event !== undefined)

/** Serves the one remote repository from this machine, whatever repository is asked for, and tells of a push. */
function serve(command: string) {
  const remote = process.env.DEV_REMOTE ?? "/srv/git/origin.git"
  hand("git-shell", ["-c", command.replace(/'[^']*'/, `'${remote}'`)])
  if (command.startsWith("git-receive-pack")) ask(true)
}

/** A nested call is a script's or Git's, not the agent's. */
function ask(nested: boolean) {
  const folder = process.env.DEV_RUN ?? "/run/dev"
  // Read only when asked to, as in `--body-file -`: in a loop, standard input is the loop's own.
  const stdin = argv.some((arg) => /(^|[=@])-$/.test(arg))
    ? readFileSync(0, "utf8")
    : ""

  const socket = connect(join(folder, "world.sock"))
  // Its world can also go without a word. To succeed then would mislead whoever waits on this command.
  const lose = (reason: string) => {
    if (isAnswered) return
    appendFileSync(join(folder, "unreached"), `${name}: ${reason}\n`)
    process.exit(127)
  }
  socket.on("error", (error) => {
    lose(error.message)
  })
  socket.on("close", () => {
    lose("no answer")
  })
  const params = { name, argv, stdin, nested, folder: process.cwd() }
  socket.write(`${JSON.stringify({ id: 1, method: "command", params })}\n`)
  createInterface({ input: socket }).on("line", (line) => {
    const { result } = JSON.parse(line) as { result: Answer }
    if (result.more !== undefined) process.stdout.write(result.more)
    else {
      const selected = finish(result, stdin)
      // By now one of this machine's own has run to its end, which the line cut short would not say.
      const params = { code: process.exitCode, selected }
      const ended = { method: "ended", params }
      socket.end(`${JSON.stringify(ended)}\n`)
    }
  })
}

function finish(answer: Answer, stdin: string) {
  isAnswered = true
  const { out = "", err = "", code = 0, own, filter } = answer
  if (name === "ssh") return undefined
  if (own) hand(`/usr/libexec/${name}`, argv, stdin)
  else if (filter) return select(out, filter, code)
  else {
    process.stdout.write(out)
    process.stderr.write(err)
    process.exitCode = code
  }
  return undefined
}
/** `input` is standard input that has already been read. */
function hand(file: string, args: readonly string[], input = "") {
  const from = input ? "pipe" : "inherit"
  const done = spawnSync(file, args, {
    stdio: [from, "inherit", "inherit"],
    input,
    // `clock.c` then sends no script back here.
    env: { ...process.env, DEV_OWN: "1" },
  })
  process.exitCode = done.status ?? 1
}

/** Prints what a jq filter makes of `out`. */
function select(out: string, filter: string, code: number) {
  const whole = `(${filter}\n) | if . == null then "" else . end`
  const { stdout, stderr, status } = spawnSync(
    "/usr/bin/jq",
    ["--raw-output", "--compact-output", whole],
    { input: out, encoding: "utf8", maxBuffer: 1 << 28 },
  )
  process.stdout.write(stdout)
  process.stderr.write(stderr)
  process.exitCode = status === 0 ? code : 1
  // Bound what crosses the socket back into the host, even for a filter that expands its input.
  return status === 0 && stdout.length <= 1_000_000 ? stdout : undefined
}
