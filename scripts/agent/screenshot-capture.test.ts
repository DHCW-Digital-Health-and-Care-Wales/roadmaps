import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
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
 * stubbed Playwright and Vite, mostly against `--url` so nothing is built: the guards
 * that keep files safe (CHO-103 S3: refusals, what cleanup removes and the route tree
 * put back) and the per-run capture summary and zero-capture warning (CHO-106 S3, which
 * would otherwise fail silently on stale or missing captures). The rest of the helper is
 * held by the observed runs recorded in CHO-103's and CHO-106's Delivery sections.
 */
const HERE = import.meta.dirname

let s: Scratch
let repo: string
let tmp: string
let shots: string
let tree: string
let route: string

function capture(args: string[], env: NodeJS.ProcessEnv = {}) {
  return runScript(
    join(repo, "scripts", "agent", "screenshot-capture.sh"),
    args,
    {
      // Outside the checkout, so a regression letting an empty SHOTS through would write
      // here, relative to the test's scratch directory, rather than into the checkout.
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
  tree = join(repo, "apps", "editor", "src", "routeTree.gen.ts")
  route = join(repo, "apps", "editor", "src", "routes", "index.tsx")
  // Saves a capture where the helper says (unless STUB_NO_SHOT), emits STUB_PW_OUT to
  // stdout as Playwright's list reporter would, and exits as told; with STUB_LATER,
  // records the route tree it sees, then changes it as another build would.
  writeStub(
    bin,
    "playwright",
    `echo "playwright $PHASE $SHOTS" >> "${s.calls}"
if [ -z "\${STUB_NO_SHOT:-}" ]; then
  touch "$SHOTS/shot-$PHASE.png"
fi
if [ -n "\${STUB_PW_OUT:-}" ]; then
  printf '%s\n' "$STUB_PW_OUT"
fi
if [ -n "\${STUB_LATER:-}" ]; then
  echo "tree $(cat "${tree}")" >> "${s.calls}"
  printf later > "${tree}"
fi
exit "\${STUB_EXIT:-0}"
`,
  )
  // As the route generator does, the build rewrites the route tree and a route file, and
  // fails unless told otherwise; the preview rewrites the tree, then listens.
  writeStub(
    bin,
    "vite",
    `echo "vite $1" >> "${s.calls}"
printf regenerated > src/routeTree.gen.ts
case "$1" in
  build)
    printf renamed > src/routes/index.tsx
    exit "\${STUB_BUILD_EXIT:-1}"
    ;;
  preview)
    while [ "$1" != --port ]; do shift; done
    exec node -e 'require("node:net").createServer((c) => c.end()).listen(Number(process.argv[1]), "127.0.0.1")' "$2"
    ;;
esac
`,
  )
  mkdirSync(join(repo, "apps", "editor", "src", "routes"), { recursive: true })
  writeFileSync(tree, "as found")
  writeFileSync(route, "as found")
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

/** An editor-api run of the spec against `URL`, with `rest` after it. */
function onUrl(phase: string, ...rest: string[]): string[] {
  return ["editor-api", phase, SPEC(), "--url", URL, ...rest]
}

describe("refusals", () => {
  it.each<[string, () => string[], () => NodeJS.ProcessEnv]>([
    // A defaulted phase would overwrite the before captures (D2).
    [
      "a missing phase, the spec in its place",
      () => ["editor-api", SPEC(), "--url", URL],
      () => ({}),
    ],
    ["an unknown phase", () => onUrl("both"), () => ({})],
    [
      "a --record that is not a record ID",
      () => onUrl("before", "--record", "../../../outside"),
      () => ({}),
    ],
    [
      "a --record with an unknown prefix",
      () => onUrl("before", "--record", "BAD-001"),
      () => ({}),
    ],
    [
      "neither --record nor SHOTS",
      () => onUrl("before"),
      () => ({ SHOTS: "" }),
    ],
    [
      "a SHOTS inside the checkout outside .artifacts/",
      () => onUrl("before"),
      () => ({ SHOTS: join(repo, "apps", "shots") }),
    ],
    [
      "a SHOTS inside what cleanup would remove",
      () => onUrl("before", "--dir", join(s.dir, "made", "run")),
      () => ({ SHOTS: join(s.dir, "made", "shots") }),
    ],
    [
      "a --dir inside the checkout",
      () => onUrl("before", "--dir", join(repo, "scratch")),
      () => ({}),
    ],
    [
      "a TMPDIR inside the checkout",
      // With --dir, so only the log would go under TMPDIR.
      () => onUrl("before", "--dir", join(s.dir, "made", "run")),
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

    const result = await capture(onUrl("before", "--dir", dir))

    expect(result.code, result.stderr).toBe(2)
    expect(readdirSync(dir)).toEqual(["mine"])
    expect(called(s.calls, "playwright")).toEqual([])
  })

  it("refuses a TMPDIR that cleanup would empty, where the log would be lost", async () => {
    const dir = join(s.dir, "shared")
    mkdirSync(dir)

    const result = await capture(onUrl("after", "--dir", dir), { TMPDIR: dir })

    expect(result.code, result.stderr).toBe(2)
    expect(readdirSync(dir)).toEqual([])
    expect(called(s.calls, "playwright")).toEqual([])
  })
})

describe("cleanup", () => {
  it("removes only the directories it made, keeping the captures, the log and what its links name", async () => {
    mkdirSync(join(s.dir, "parent"))

    const result = await capture(
      onUrl("after", "--dir", join(s.dir, "parent", "made", "run")),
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

    const result = await capture(onUrl("after", "--dir", dir))

    expect(result.code, result.stderr).toBe(0)
    expect(readdirSync(dir)).toEqual([])
    expect(readdirSync(shots)).toEqual(["shot-after.png"])
  })

  it.each(["CHO-103", "XXX-001"])(
    "saves under the checkout's .artifacts/ for --record %s, removing its own mktemp directory",
    async (record) => {
      const result = await capture(onUrl("before", "--record", record), {
        SHOTS: "",
      })

      expect(result.code, result.stderr).toBe(0)
      expect(
        readdirSync(join(repo, ".artifacts", "screenshots", record)),
      ).toEqual(["shot-before.png"])
      expect(readdirSync(tmp).filter((name) => !name.endsWith(".log"))).toEqual(
        [],
      )
    },
  )

  it("puts back the route tree and route file that a failed editor build rewrote", async () => {
    const result = await capture(["editor-api", "after", SPEC()])

    expect(result.code).toBe(1)
    expect(called(s.calls, "vite")).toEqual(["build"])
    expect(readFileSync(tree, "utf8")).toBe("as found")
    expect(readFileSync(route, "utf8")).toBe("as found")
  })

  it("removes a route tree the build made where there was none", async () => {
    rmSync(tree)

    const result = await capture(["editor-api", "after", SPEC()])

    expect(result.code).toBe(1)
    expect(existsSync(tree)).toBe(false)
  })

  it("keeps the checkout as found while the capture runs, then leaves a later change alone", async () => {
    const result = await capture(["editor-sheets", "after", SPEC()], {
      STUB_BUILD_EXIT: "0",
      STUB_LATER: "1",
    })

    expect(result.code, result.stderr).toBe(0)
    expect(called(s.calls, "vite")).toEqual(["build", "preview"])
    expect(called(s.calls, "tree")).toEqual(["as found"])
    expect(readFileSync(tree, "utf8")).toBe("later")
    expect(readFileSync(route, "utf8")).toBe("as found")
  })
})

describe("capture summary", () => {
  it("reports only captures written in this run and Playwright's summary line", async () => {
    mkdirSync(shots)
    writeFileSync(join(shots, "earlier-after.png"), "earlier")

    const result = await capture(onUrl("after"), {
      STUB_PW_OUT: "  1 skipped\n  2 passed (1.4s)",
    })

    expect(result.code, result.stderr).toBe(0)
    expect(result.stderr).toBe("")
    expect(result.stdout).toContain("1 *-after.png written")
    expect(result.stdout).toContain("1 skipped, 2 passed (1.4s)")
    expect(result.stdout).toContain("  shot-after.png")
    expect(result.stdout).not.toContain("earlier-after.png")
  })

  it("warns on stderr and still exits 0 when no capture for the phase was written or updated", async () => {
    mkdirSync(shots)
    writeFileSync(join(shots, "earlier-before.png"), "earlier")

    const result = await capture(onUrl("before"), { STUB_NO_SHOT: "1" })

    expect(result.code).toBe(0)
    expect(result.stdout).toContain("0 *-before.png written")
    expect(result.stderr).toContain("warning: no *-before.png files")
    expect(result.stderr).toContain(shots)
  })
})
