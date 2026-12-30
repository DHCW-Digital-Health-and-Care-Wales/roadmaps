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
  /** One additional probe this many minutes before expiry, for a CLI with a free probe. */
  earlyMinutes?: number
  args: readonly string[]
  env: Readonly<Record<string, string>>
}

/** When it ends. An error says nothing of what the file holds, as a parser's own would. */
function expiry({ file, ends }: SignIn) {
  let time = NaN
  try {
    time = ends(JSON.parse(readFileSync(file, "utf8")) as never)
  } catch {
    // Then it stays unknown.
  }
  if (Number.isFinite(time)) return time
  throw new Error(`${file} does not say when its sign-in ends`)
}

/** Share a CLI call between workers, never the wait for a longer trial to fit. */
export class Renewal {
  private readonly signIn: SignIn
  private renewing = false
  private checked = 0
  private next = 0
  private tries = 0

  constructor(signIn: SignIn) {
    this.signIn = signIn
  }

  /** When to check again, or undefined if the trial fits now. */
  async retryAt(minutes: number): Promise<number | undefined> {
    // Another worker is calling the CLI. It can take two minutes, so look for other work.
    if (this.renewing) return Date.now() + MINUTE / 6
    const end = expiry(this.signIn)
    if (end - Date.now() >= minutes * MINUTE) return
    if (this.checked !== end || Date.now() >= this.next) {
      this.renewing = true
      try {
        const current = await this.renew(end)
        if (current - Date.now() >= minutes * MINUTE) return
      } finally {
        this.renewing = false
      }
    }
    return Math.min(this.next, Date.now() + MINUTE)
  }

  /** For a question that cannot be deferred in favour of another trial. */
  async outlast(minutes: number, allowRenewal = true) {
    if (!allowRenewal) {
      if (expiry(this.signIn) - Date.now() < minutes * MINUTE)
        throw new Error(
          "Sign in before judging. Renewal would require another model call.",
        )
      return
    }
    for (;;) {
      const retry = await this.retryAt(minutes)
      if (retry === undefined) return
      await wait(Math.max(0, retry - Date.now()))
    }
  }

  private async renew(end: number) {
    const { earlyMinutes = 0, file } = this.signIn
    const started = Date.now()
    await call(this.signIn)
    const current = expiry(this.signIn)
    if (current !== end) {
      this.tries = 0
      this.next = Date.now() + MINUTE
      return current
    }
    if (this.checked !== end) this.tries = 0
    this.checked = end
    const early = end - earlyMinutes * MINUTE
    if (started < early) this.next = early
    else if (started < end) this.next = end
    else {
      if (++this.tries === TRIES)
        throw new Error(
          `${file} has ended, and its CLI does not renew it. Sign in again`,
        )
      this.next = Date.now() + MINUTE / 6
    }
    console.log(
      `Next renewal attempt for ${file} at ${new Date(this.next).toISOString()}`,
    )
    return current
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
