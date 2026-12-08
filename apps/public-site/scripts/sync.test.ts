import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import type { RequestListener } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { syncRoadmaps } from "./sync.ts"
import {
  answer,
  json,
  type LocalApi,
  roadmap,
  serveApi,
} from "./test/public-api.ts"

describe("syncRoadmaps", () => {
  let dir: string
  let output: URL
  let api: LocalApi | undefined

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "site-sync-"))
    output = pathToFileURL(join(dir, ".data", "roadmaps.json"))
  })

  afterEach(async () => {
    rmSync(dir, { recursive: true, force: true })
    await api?.close()
    api = undefined
  })

  /** The sync's settings for the API on 127.0.0.1, answering with `handler`. */
  async function apiEnv(handler: RequestListener) {
    api = await serveApi(handler)
    return {
      ROADMAPS_SOURCE: "api",
      ROADMAPS_API_ORIGIN: api.origin,
      ROADMAPS_TENANT_SLUG: "dhcw",
    }
  }

  it("writes the API's roadmaps as the snapshot, the directory made", async () => {
    const env = await apiEnv(json(answer()))

    await syncRoadmaps({ env, argv: [], output })

    const written: unknown = JSON.parse(readFileSync(output, "utf8"))
    expect(written).toMatchObject([{ slug: "choose-pharmacy" }])
  })

  // One failure in the read, one in the snapshot's own checks after it.
  it.each<[string, RequestListener]>([
    ["a refused read", json({ code: "request.not_found" }, { status: 404 })],
    [
      "roadmaps the snapshot's checks refuse",
      json(answer([roadmap("twice"), roadmap("twice")])),
    ],
  ])("leaves the last snapshot as it was on %s", async (_case, handler) => {
    const env = await apiEnv(handler)
    const before = '[{"slug":"earlier"}]\n'
    mkdirSync(new URL("./", output))
    writeFileSync(output, before)

    await expect(syncRoadmaps({ env, argv: [], output })).rejects.toThrow()

    expect(readFileSync(output, "utf8")).toBe(before)
  })

  it("writes nothing when the source is refused, before any read", async () => {
    await expect(
      syncRoadmaps({
        env: { ROADMAPS_SOURCE: "spreadsheet" },
        argv: [],
        output,
      }),
    ).rejects.toThrow(/ROADMAPS_SOURCE/)

    expect(existsSync(new URL("./", output))).toBe(false)
  })
})
