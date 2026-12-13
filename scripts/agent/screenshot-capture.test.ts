import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  called,
  makeScratch,
  runScript,
  type Scratch,
  writeStub,
} from "./test-support.ts"

/**
 * Drives a copy of `screenshot-capture.sh` in a scratch checkout whose editor has a
 * stubbed Playwright, against `--url` so nothing is built: only the guards that keep
 * files safe (CHO-103 S3), the refusals and what cleanup removes. The rest of the helper
 * is held by the runs recorded in CHO-103's Delivery.
 */
const HERE = import.meta.dirname

let s: Scratch
let repo: string
let tmp: string
let shots: string

function capture(args: string[], env: NodeJS.ProcessEnv = {}) {
  return runScript(
    join(repo, "scripts", "agent", "screenshot-capture.sh"),
    args,
    {
      // Outside the checkout, so a SHOTS left empty would name a directory open to writes.
      cwd: s.dir,
      env: { ...s.env, TMPDIR: tmp, SHOTS: shots, ...env },
    },
  )
}

beforeEach(async () => {
  s = makeScratch("screenshot-capture-script-")
  repo = join(s.dir, "repo")
  tmp = join(s.dir, "tmp")
  shots = join(s.dir, "shots")
  mkdirSync(tmp)
  mkdirSync(join(repo, "scripts", "agent", "lib"), { recursive: true })
  copyFileSync(
    join(HERE, "screenshot-capture.sh"),
    join(repo, "scripts", "agent", "screenshot-capture.sh"),
  )
  copyFileSync(
    join(HERE, "lib", "scratch.sh"),
    join(repo, "scripts", "agent", "lib", "scratch.sh"),
  )
  const bin = join(repo, "apps", "editor", "node_modules", ".bin")
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(repo, "apps", "editor", "node_modules", "kept"), "")
  mkdirSync(join(repo, "apps", "editor", "tests", "e2e"), { recursive: true })
  writeFileSync(join(repo, "apps", "editor", "tests", "e2e", "kept"), "")
  // Saves a capture where the helper says, as a spec would, and exits as told.
  writeStub(
    bin,
    "playwright",
    `echo "playwright $PHASE $SHOTS" >> "${s.calls}"
touch "$SHOTS/shot-$PHASE.png"
exit "\${STUB_EXIT:-0}"
`,
  )
  writeFileSync(join(s.dir, "capture.spec.ts"), "")
  // As in a checkout that has saved captures before, so a --record of ../ resolves.
  mkdirSync(join(repo, ".artifacts", "screenshots"), { recursive: true })
  await runScript("git", ["init", "--quiet", repo], { cwd: s.dir, env: s.env })
})

afterEach(() => {
  s.remove()
})

const SPEC = () => join(s.dir, "capture.spec.ts")
const URL = "http://localhost:9/"

describe("refusals", () => {
  it.each<[string, () => string[], () => NodeJS.ProcessEnv]>([
    // A defaulted phase would overwrite the before captures (D2).
    [
      "a missing phase, the spec in its place",
      () => ["editor-api", SPEC(), "--url", URL],
      () => ({}),
    ],
    [
      "a --record that is not a record ID",
      () => [
        "editor-api",
        "before",
        SPEC(),
        "--url",
        URL,
        "--record",
        "../../../outside",
      ],
      () => ({}),
    ],
    [
      "neither --record nor SHOTS",
      () => ["editor-api", "before", SPEC(), "--url", URL],
      () => ({ SHOTS: "" }),
    ],
    [
      "a SHOTS inside the checkout outside .artifacts/",
      () => ["editor-api", "before", SPEC(), "--url", URL],
      () => ({ SHOTS: join(repo, "apps", "shots") }),
    ],
    [
      "a SHOTS inside what cleanup would remove",
      () => [
        "editor-api",
        "before",
        SPEC(),
        "--url",
        URL,
        "--dir",
        join(s.dir, "made", "run"),
      ],
      () => ({ SHOTS: join(s.dir, "made", "shots") }),
    ],
    [
      "a --dir inside the checkout",
      () => [
        "editor-api",
        "before",
        SPEC(),
        "--url",
        URL,
        "--dir",
        join(repo, "scratch"),
      ],
      () => ({}),
    ],
    [
      "a TMPDIR inside the checkout",
      // With --dir, so only the log would go under TMPDIR.
      () => [
        "editor-api",
        "before",
        SPEC(),
        "--url",
        URL,
        "--dir",
        join(s.dir, "made", "run"),
      ],
      () => ({ TMPDIR: join(repo, "apps") }),
    ],
  ])("refuses %s with 2, making and running nothing", async (_, args, env) => {
    mkdirSync(shots)
    writeFileSync(join(shots, "shot-before.png"), "earlier")

    const result = await capture(args(), env())

    expect(result.code, result.stderr).toBe(2)
    expect(called(s.calls, "playwright")).toEqual([])
    expect(readFileSync(join(shots, "shot-before.png"), "utf8")).toBe("earlier")
    expect(existsSync(join(s.dir, "made"))).toBe(false)
    expect(existsSync(join(repo, "scratch"))).toBe(false)
    expect(readdirSync(tmp)).toEqual([])
  })

  it("refuses a --dir that is not empty, leaving its files", async () => {
    const dir = join(s.dir, "full")
    mkdirSync(dir)
    writeFileSync(join(dir, "mine"), "")

    const result = await capture([
      "editor-api",
      "before",
      SPEC(),
      "--url",
      URL,
      "--dir",
      dir,
    ])

    expect(result.code, result.stderr).toBe(2)
    expect(readdirSync(dir)).toEqual(["mine"])
    expect(called(s.calls, "playwright")).toEqual([])
  })
})

describe("cleanup", () => {
  it("removes only the directories it made, keeping the captures, the log and what its links name", async () => {
    mkdirSync(join(s.dir, "parent"))
    const dir = join(s.dir, "parent", "made", "run")

    const result = await capture(
      ["editor-api", "after", SPEC(), "--url", URL, "--dir", dir],
      { STUB_EXIT: "1" },
    )

    expect(result.code).toBe(1)
    expect(called(s.calls, "playwright")).toEqual([`after ${shots}`])
    expect(readdirSync(join(s.dir, "parent"))).toEqual([])
    expect(readdirSync(shots)).toEqual(["shot-after.png"])
    const [log, ...others] = readdirSync(tmp)
    expect(others).toEqual([])
    expect(result.stderr).toContain(join(tmp, log ?? ""))
    expect(
      existsSync(join(repo, "apps", "editor", "node_modules", "kept")),
    ).toBe(true)
    expect(
      existsSync(join(repo, "apps", "editor", "tests", "e2e", "kept")),
    ).toBe(true)
  })

  it("empties a --dir that already existed rather than removing it", async () => {
    const dir = join(s.dir, "empty")
    mkdirSync(dir)

    const result = await capture([
      "editor-api",
      "after",
      SPEC(),
      "--url",
      URL,
      "--dir",
      dir,
    ])

    expect(result.code, result.stderr).toBe(0)
    expect(readdirSync(dir)).toEqual([])
    expect(readdirSync(shots)).toEqual(["shot-after.png"])
  })

  it("saves under the checkout's .artifacts/ for --record, removing its own mktemp directory", async () => {
    const result = await capture(
      ["editor-api", "before", SPEC(), "--url", URL, "--record", "CHO-103"],
      { SHOTS: "" },
    )

    expect(result.code, result.stderr).toBe(0)
    expect(
      readdirSync(join(repo, ".artifacts", "screenshots", "CHO-103")),
    ).toEqual(["shot-before.png"])
    expect(readdirSync(tmp).filter((name) => !name.endsWith(".log"))).toEqual(
      [],
    )
  })
})
