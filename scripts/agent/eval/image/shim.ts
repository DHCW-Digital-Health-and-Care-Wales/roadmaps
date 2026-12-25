#!/usr/bin/env node
// Several commands are this file by another name. It sends the call over a socket and prints the answer.
import { spawnSync } from "node:child_process"
import { appendFileSync, readFileSync } from "node:fs"
import { connect } from "node:net"
import { basename, join } from "node:path"
import { createInterface } from "node:readline"

const folder = process.env.DEV_RUN ?? "/run/dev"
const name = basename(process.argv[1] ?? "")
const argv = process.argv.slice(2)
// Read only when asked to, as in `--body-file -`: in a loop, standard input is the loop's own.
const stdin = argv.some((arg) => /(^|[=@])-$/.test(arg))
  ? readFileSync(0, "utf8")
  : ""

const socket = connect(join(folder, "world.sock"))
socket.on("error", (error) => {
  appendFileSync(join(folder, "unreached"), `${name}: ${error.message}\n`)
  process.exitCode = 127
})
const params = { name, argv, stdin }
socket.write(`${JSON.stringify({ id: 1, method: "command", params })}\n`)
createInterface({ input: socket }).once("line", (line) => {
  socket.end()
  const { result } = JSON.parse(line) as {
    result: { out?: string; err?: string; code?: number; now: number }
  }
  if (name === "date") {
    process.exitCode = date(result.now)
    return
  }
  process.stdout.write(result.out ?? "")
  process.stderr.write(result.err ?? "")
  process.exitCode = result.code ?? 0
})

/** Prints `now`, or what was asked of it, such as `-d "+3 minutes"`. */
function date(now: number) {
  const at = new Date(now).toISOString()
  const print = (args: readonly string[]) =>
    spawnSync("/usr/bin/date", [`--date=${at}`, ...args], { encoding: "utf8" })
  const relative = print(
    argv.map((arg, n) =>
      /^(-d|--date)$/.test(argv[n - 1] ?? "")
        ? `${at} ${arg}`
        : arg.replace(/^(-d|--date=)(?=.)/, `$1${at} `),
    ),
  )
  // A whole date can't follow another.
  const { stdout, stderr, status } =
    relative.status === 0 ? relative : print(argv)
  process.stdout.write(stdout)
  process.stderr.write(stderr)
  return status ?? 1
}
