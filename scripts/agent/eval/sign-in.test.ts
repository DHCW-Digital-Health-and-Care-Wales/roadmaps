import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { outlast } from "./sign-in.ts"

/** Time passes only while the runner waits. */
const wait = vi.hoisted(() => (ms: number) => {
  vi.setSystemTime(Date.now() + ms)
  return Promise.resolve()
})
vi.mock("node:timers/promises", () => ({ setTimeout: wait }))

const MINUTE = 60_000
let folder: string
let file: string
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.spyOn(console, "log").mockReturnValue()
  folder = mkdtempSync(join(tmpdir(), "sign-in-"))
  file = join(folder, "token")
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  rmSync(folder, { recursive: true })
})

const lasting = (minutes: number) => {
  writeFileSync(file, JSON.stringify({ end: Date.now() + minutes * MINUTE }))
}
const calls = () => {
  try {
    return readFileSync(join(folder, "calls"), "utf8").trim().split("\n")
  } catch {
    return []
  }
}
/** A CLI that notes the folder and environment it is called in, and then does as `script` says. */
function signIn(script = "") {
  const program = join(folder, "cli")
  const note = `echo "[$(ls -A)] $GIVEN $TOKEN" >> ${folder}/calls`
  writeFileSync(program, `#!/bin/sh\n${note}\n${script}\n`)
  chmodSync(program, 0o755)
  const ends = ({ end }: { end: number }) => end
  return { file, ends, program, args: [], env: { GIVEN: "given" } }
}
/** Renews it for an hour and a half from now, by the clock of the test. */
const renews = () => {
  const end = JSON.stringify({ end: Date.now() + 90 * MINUTE })
  return `echo '${end}' > ${file}`
}

it("leaves a sign-in alone that lasts long enough", async () => {
  lasting(30)
  await outlast(signIn(renews()), 25)
  expect(calls()).toEqual([])
})

it("has the CLI renew one that doesn't, in an empty folder and without our own environment", async () => {
  vi.stubEnv("TOKEN", "ours")
  lasting(-5)
  await outlast(signIn(renews()), 25)
  expect(calls()).toEqual(["[] given"])
  vi.unstubAllEnvs()
})

it("waits for its end when the CLI renews it no sooner", async () => {
  lasting(20)
  const cli = signIn(`[ $(wc -l < ${folder}/calls) -lt 2 ] || ${renews()}`)
  const before = Date.now()
  await outlast(cli, 25)
  expect(calls()).toHaveLength(2)
  expect(Date.now() - before).toBeGreaterThanOrEqual(20 * MINUTE)
})

it("gives up when it has ended and the CLI can't renew it", async () => {
  lasting(-5)
  await expect(outlast(signIn("exit 1"), 25)).rejects.toThrow("Sign in again")
  expect(calls()).toHaveLength(3)
})

it.each(["secret-words", "{}", '{"end":"soon"}'])(
  "stops at %s, which doesn't say when it ends, and repeats none of it",
  async (text) => {
    writeFileSync(file, text)
    const failed = expect(outlast(signIn(), 25)).rejects
    await failed.toThrow(/^\S+ does not say when its sign-in ends$/)
    expect(calls()).toEqual([])
  },
)
