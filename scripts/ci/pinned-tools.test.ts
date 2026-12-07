import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

/** The download a stub `curl` serves, and its checksum. */
const BODY = "a pinned tool\n"
const SHA256 = createHash("sha256").update(BODY).digest("hex")
const URL = "https://example.test/releases/tool_linux_amd64.tar.gz"
const NAME = "tool_linux_amd64.tar.gz"

const SCRIPT = join(import.meta.dirname, "pinned-tools.sh")

/**
 * A `curl` that logs each call and writes `BODY` to its `-o` file, or fails as a
 * network error does when `CURL_FAILS` is set.
 */
const CURL = `#!/usr/bin/env bash
echo "$*" >> "$CURL_LOG"
[ -z "\${CURL_FAILS:-}" ] || exit 22
while [ "$#" -gt 0 ]; do
  if [ "$1" = "-o" ]; then printf '%s' "$BODY" > "$2"; shift; fi
  shift
done
`

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pinned-tools-"))
  mkdirSync(join(dir, "bin"))
  writeFileSync(join(dir, "bin", "curl"), CURL)
  chmodSync(join(dir, "bin", "curl"), 0o755)
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

interface Fetch {
  status: number | null
  stderr: string
  /** The file `_fetch` wrote, or null when it wrote none. */
  file: string | null
  /** How many times `curl` ran. */
  downloads: number
}

/** Sources the script as its callers do and fetches `URL` into a new directory. */
function fetch(
  env: Record<string, string> = {},
  sha256: string = SHA256,
  body: string = BODY,
): Fetch {
  const into = mkdtempSync(join(dir, "into-"))
  const log = join(dir, "curl.log")
  writeFileSync(log, "", { flag: "a" })
  const before = readFileSync(log, "utf8").split("\n").length
  const result = spawnSync(
    "bash",
    [
      "-c",
      `set -euo pipefail; source "${SCRIPT}"; if _fetch "$0" "$1" "$2"; then exit 0; else exit 7; fi`,
      URL,
      sha256,
      join(into, NAME),
    ],
    {
      encoding: "utf8",
      env: {
        PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
        HOME: join(dir, "home"),
        CURL_LOG: log,
        BODY: body,
        ...env,
      },
    },
  )
  const written = readdirSync(into).includes(NAME)
  return {
    status: result.status,
    stderr: result.stderr,
    file: written ? readFileSync(join(into, NAME), "utf8") : null,
    downloads: readFileSync(log, "utf8").split("\n").length - before,
  }
}

const cacheDir = (): string => join(dir, "cache")
const cached = (): string => join(cacheDir(), SHA256, NAME)

describe("pinned-tools.sh's _fetch", () => {
  it("downloads once, then serves each later fetch from the cache", () => {
    const env = { ROADMAPS_TOOL_CACHE: cacheDir() }

    const first = fetch(env)
    const second = fetch(env)

    expect(first).toEqual({ status: 0, stderr: "", file: BODY, downloads: 1 })
    expect(second).toEqual({ status: 0, stderr: "", file: BODY, downloads: 0 })
    // The atomic copy leaves no partial file beside the cached one.
    expect(readdirSync(join(cacheDir(), SHA256))).toEqual([NAME])
  })

  it("downloads afresh over a cached file that fails its checksum", () => {
    mkdirSync(join(cacheDir(), SHA256), { recursive: true })
    writeFileSync(cached(), "tampered\n")

    const result = fetch({ ROADMAPS_TOOL_CACHE: cacheDir() })

    expect(result).toEqual({ status: 0, stderr: "", file: BODY, downloads: 1 })
    expect(readFileSync(cached(), "utf8")).toBe(BODY)
  })

  it.each([
    ["a download that fails its checksum", {}, "tampered\n"],
    ["a failed download", { CURL_FAILS: "1" }, BODY],
  ])(
    "fails, even inside a caller's if, and leaves and caches nothing for %s",
    (_case, env, body) => {
      const result = fetch(
        { ROADMAPS_TOOL_CACHE: cacheDir(), ...env },
        SHA256,
        body,
      )

      expect(result.status).toBe(7)
      expect(result.downloads).toBe(1)
      expect(result.file).toBeNull()
      expect(readdirSync(dir)).not.toContain("cache")
    },
  )

  it("leaves an install tested by its caller nothing to run when no copy passes", () => {
    const pinned = spawnSync(
      "bash",
      ["-c", `source "${SCRIPT}"; echo "$OSV_SCANNER_SHA256"`],
      { encoding: "utf8" },
    ).stdout.trim()
    mkdirSync(join(cacheDir(), pinned), { recursive: true })
    writeFileSync(
      join(cacheDir(), pinned, "osv-scanner_linux_amd64"),
      "planted\n",
    )
    const into = mkdtempSync(join(dir, "into-"))

    const result = spawnSync(
      "bash",
      [
        "-c",
        `source "${SCRIPT}"; if install_osv_scanner "$0"; then exit 0; else exit 7; fi`,
        into,
      ],
      {
        encoding: "utf8",
        env: {
          PATH: `${join(dir, "bin")}:${process.env.PATH ?? ""}`,
          CURL_LOG: join(dir, "curl.log"),
          CURL_FAILS: "1",
          ROADMAPS_TOOL_CACHE: cacheDir(),
        },
      },
    )

    expect(result.status).toBe(7)
    expect(readdirSync(into)).toEqual([])
  })

  it("still fetches, and says so, when the cache cannot be written", () => {
    writeFileSync(join(dir, "not-a-directory"), "")

    const result = fetch({
      ROADMAPS_TOOL_CACHE: join(dir, "not-a-directory", "cache"),
    })

    expect(result).toMatchObject({ status: 0, file: BODY, downloads: 1 })
    expect(result.stderr).toContain("pinned-tools: not cached")
  })

  it.each([
    [
      "XDG_CACHE_HOME's",
      { XDG_CACHE_HOME: "xdg" },
      ["xdg", "roadmaps", "pinned-tools"],
    ],
    [
      "the home directory's",
      {},
      ["home", ".cache", "roadmaps", "pinned-tools"],
    ],
  ])("caches in %s by default", (_case, env: Record<string, string>, parts) => {
    const resolved = Object.fromEntries(
      Object.entries(env).map(([key, value]) => [key, join(dir, value)]),
    )

    fetch(resolved)

    expect(readdirSync(join(dir, ...parts, SHA256))).toEqual([NAME])
  })
})
