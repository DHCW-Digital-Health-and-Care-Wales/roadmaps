import { symlinkSync } from "node:fs"
import { basename, join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  called,
  makeScratch,
  runScript,
  type Scratch,
  writeStub,
} from "./test-support.ts"

/**
 * Drives `host-check.sh` with a PATH of stubs and the text tools it needs, so it reads
 * nothing of this machine but `/run/reboot-required`, whose line no test looks at.
 */
const SCRIPT = join(import.meta.dirname, "host-check.sh")

let s: Scratch

/** Stubs `docker`: what `ps` and `buildx du` print, at a fixed data directory. */
function stubDocker({ ps, cache }: { ps: string; cache: string }): void {
  writeStub(
    s.bin,
    "docker",
    `echo "docker $*" >> "${s.calls}"
case "$1" in
  info) echo /srv/docker ;;
  ps) printf '${ps}' ;;
  buildx) printf '${cache}' ;;
esac
`,
  )
}

/** Stubs `df` with two paths on one filesystem and one on another. */
function stubDf(percent: number): void {
  const row = `/dev/a 100 1 1 ${String(percent)}%% /\\n`
  writeStub(
    s.bin,
    "df",
    `printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\\n${row}${row}/dev/b 100 1 1 10%% /srv\\n'\n`,
  )
}

async function check(): Promise<string> {
  const result = await runScript(SCRIPT, [], {
    cwd: s.dir,
    env: { ...s.env, PATH: s.bin },
  })
  expect(result.stderr).toBe("")
  expect(result.code).toBe(0)
  return result.stdout
}

beforeEach(() => {
  s = makeScratch("host-check-script-")
  // Where both Linux and macOS keep them.
  for (const tool of ["/bin/bash", "/usr/bin/awk", "/usr/bin/dirname"])
    symlinkSync(tool, join(s.bin, basename(tool)))
})

afterEach(() => {
  s.remove()
})

describe("host-check.sh", () => {
  it("names each difference with its fix, asking Docker only to read", async () => {
    writeStub(s.bin, "apt-config", `echo "reboot='true'"\n`)
    writeStub(s.bin, "python3", "exit 1\n")
    stubDf(85)
    stubDocker({
      ps: "roadmaps-slot-4-db-1 Up 2 days (healthy)\\nroadmaps-jaeger-1 Up 3 weeks\\n",
      cache:
        "base|[]|2 weeks ago|false|700MB\\nchild|[base]|7 days ago|false|4.6GB\\n",
    })

    const out = await check()

    for (const [difference, command] of [
      ["Security updates reboot", "sudo tee /etc/apt/apt.conf.d/99agent-host"],
      ["python does not run", "sudo apt install python-is-python3"],
      ["python3 has no Pillow", "sudo apt install python3-pil"],
      ["The disk at / is 85% full", "docs/operations/agent-host.md"],
      ["Docker can free 5 GB", "docker builder prune --filter until=168h"],
      ["roadmaps-slot-4-db-1", "docker stop roadmaps-slot-4-db-1"],
      ["roadmaps-jaeger-1", "docker stop roadmaps-jaeger-1"],
    ] as const) {
      const lines = out.split("\n")
      const at = lines.findIndex((line) => line.includes(difference))
      expect(lines[at]).toMatch(/^\[fix\]/)
      expect(lines[at + 1]).toContain(command)
    }
    expect(out.match(/The disk at \/ /g)).toHaveLength(1)
    expect(out).toContain("[ok]    The disk at /srv is 10% full")
    for (const call of called(s.calls, "docker"))
      expect(call).toMatch(/^(info|ps|buildx du) --format /)
  })

  it("passes a machine set up as the runbook says", async () => {
    // An unset option, which leaves automatic reboots off, prints nothing.
    writeStub(s.bin, "apt-config", "")
    writeStub(s.bin, "python", "")
    writeStub(s.bin, "python3", "")
    stubDf(84)
    stubDocker({
      ps: "roadmaps-slot-4-db-1 Up 47 hours (healthy)\\n",
      // Too little to matter, too recent, shared, and what the last two are built on.
      cache: [
        "small|[]|2 weeks ago|false|4.9GB",
        "base|[]|3 weeks ago|false|90GB",
        "middle|[base]|2 weeks ago|false|90GB",
        "recent|[other middle]|6 days ago|false|90GB",
        "other|[]|2 weeks ago|false|90GB",
        "shared|[under]|2 weeks ago|true|90GB",
        "under|[]|2 weeks ago|false|90GB",
        "",
      ].join("\\n"),
    })

    const out = await check()

    expect(out.match(/^\[ok\]/gm)).toHaveLength(7)
    expect(out).not.toContain("[skip]")
  })

  it("says what it could not check, never that it is fine", async () => {
    writeStub(s.bin, "apt-config", "exit 1\n")
    writeStub(s.bin, "df", "exit 1\n")
    writeStub(s.bin, "docker", "exit 1\n")

    const out = await check()

    expect(out.match(/^\[skip\]/gm)).toHaveLength(4)
    expect(out).not.toContain("[ok]")
  })
})
