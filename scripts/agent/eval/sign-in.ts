/** Keeps this machine signed in to a CLI. Of a sign-in it reads only when that ends, and the CLI itself renews it. */
import { execFile } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as wait } from "node:timers/promises"
import { promisify } from "node:util"

const MINUTE = 60_000
/** Calls that may fail to renew a sign-in that has ended, before a person has to. */
const TRIES = 3

export interface SignIn {
  /** The CLI's own file. */
  file: string
  /** When it ends, from that file as parsed. */
  ends: (signIn: never) => number
  /** An ordinary call of the CLI, which renews it if it is about to end. */
  program: string
  args: readonly string[]
  env: Readonly<Record<string, string>>
}

/** Milliseconds until it ends. An error says nothing of what the file holds, as a parser's own would. */
function left({ file, ends }: SignIn) {
  let time = NaN
  try {
    time = ends(JSON.parse(readFileSync(file, "utf8")) as never)
  } catch {
    // Then it stays unknown.
  }
  if (Number.isFinite(time)) return time - Date.now()
  throw new Error(`${file} does not say when its sign-in ends`)
}

/** Makes sure that a sign-in lasts for some minutes more, or throws. */
export async function outlast(signIn: SignIn, minutes: number) {
  const isShort = () => left(signIn) < minutes * MINUTE
  for (let tries = 0; isShort();) {
    await call(signIn)
    if (!isShort()) return
    const rest = left(signIn)
    if (rest <= 0 && ++tries === TRIES)
      throw new Error(
        `${signIn.file} has ended, and its CLI does not renew it. Sign in again`,
      )
    // A CLI may renew a sign-in only once it has ended, or nearly.
    const until = rest > 0 ? rest + 1000 : MINUTE / 6
    console.log(
      `Waiting ${String(Math.ceil(until / MINUTE))} min to renew ${signIn.file}`,
    )
    await wait(until)
  }
}

/** In an empty folder and with none of this process's environment, which could hold a sign-in of its own. */
async function call({ program, args, env }: SignIn) {
  const cwd = mkdtempSync(join(tmpdir(), "call-"))
  const { HOME, PATH } = process.env
  try {
    const done = promisify(execFile)(program, args, {
      cwd,
      env: { HOME, PATH, ...env },
      timeout: 2 * MINUTE,
    })
    done.child.stdin?.end()
    await done
  } catch {
    // Whether it did its work shows in the file. What it prints may name its user, so it is not passed on.
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}
