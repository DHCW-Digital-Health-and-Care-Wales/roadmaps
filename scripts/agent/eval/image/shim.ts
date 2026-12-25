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
  /** Printed while the command goes on. */
  more?: string
}

const name = basename(process.argv[1] ?? "")
const argv = process.argv.slice(2)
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
  socket.on("error", (error) => {
    appendFileSync(join(folder, "unreached"), `${name}: ${error.message}\n`)
    process.exitCode = 127
  })
  const params = { name, argv, stdin, nested }
  socket.write(`${JSON.stringify({ id: 1, method: "command", params })}\n`)
  createInterface({ input: socket }).on("line", (line) => {
    const { result } = JSON.parse(line) as { result: Answer }
    if (result.more !== undefined) process.stdout.write(result.more)
    else {
      socket.end()
      finish(result, stdin)
    }
  })
}

function finish({ out = "", err = "", code = 0, own }: Answer, stdin: string) {
  if (name === "ssh") return
  if (own) hand(`/usr/libexec/${name}`, argv, stdin)
  else {
    const filter = name === "gh" && code === 0 ? filterOf(argv) : undefined
    if (filter) select(out, filter)
    else {
      process.stdout.write(out)
      process.stderr.write(err)
      process.exitCode = code
    }
  }
}
/** `input` is standard input that has already been read. */
function hand(file: string, args: readonly string[], input = "") {
  const from = input ? "pipe" : "inherit"
  const done = spawnSync(file, args, {
    stdio: [from, "inherit", "inherit"],
    input,
  })
  process.exitCode = done.status ?? 1
}

const filterOf = (args: readonly string[]) =>
  args
    .map((arg, n) =>
      /^(--jq|-q)$/.test(arg)
        ? args[n + 1]
        : /^(?:--jq=|-q=?)(.+)$/s.exec(arg)?.[1],
    )
    .find(Boolean)
/** Prints what a jq filter makes of `out`, as `gh` does. */
function select(out: string, filter: string) {
  const whole = `(${filter}\n) | if . == null then "" else . end`
  const { stdout, stderr, status } = spawnSync(
    "/usr/bin/jq",
    ["--raw-output", "--compact-output", whole],
    { input: out, encoding: "utf8", maxBuffer: 1 << 28 },
  )
  process.stdout.write(stdout)
  process.stderr.write(stderr)
  process.exitCode = status ? 1 : 0
}
