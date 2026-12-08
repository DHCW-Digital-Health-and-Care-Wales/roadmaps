import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { createServer, type RequestListener, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { syncRoadmaps } from "./sync.ts"

const text = (en: string) => ({ en, cy: null })

const published = {
  tenant: { slug: "dhcw", name: text("DHCW") },
  licence: { name: text("OGL"), url: text("https://licence.example/") },
  roadmaps: [
    {
      slug: "choose-pharmacy",
      title: text("Choose Pharmacy"),
      category: null,
      family: null,
      statusLabel: null,
      lastUpdated: null,
      publishedAt: "2026-12-01T10:00:00Z",
      vision: null,
      serviceDescription: null,
      productLead: null,
      items: [],
    },
  ],
}

describe("syncRoadmaps", () => {
  let dir: string
  let output: URL
  let server: Server | undefined

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "site-sync-"))
    output = pathToFileURL(join(dir, ".data", "roadmaps.json"))
  })

  afterEach(async () => {
    rmSync(dir, { recursive: true, force: true })
    const running = server
    server = undefined
    if (!running) return
    running.closeAllConnections()
    await new Promise((resolve) => running.close(resolve))
  })

  /** The API on 127.0.0.1, answering every request with `handler`. */
  async function apiEnv(handler: RequestListener) {
    server = createServer(handler)
    await new Promise<void>((resolve) =>
      server?.listen(0, "127.0.0.1", resolve),
    )
    const { port } = server.address() as AddressInfo
    return {
      ROADMAPS_SOURCE: "api",
      ROADMAPS_API_ORIGIN: `http://127.0.0.1:${String(port)}`,
      ROADMAPS_TENANT_SLUG: "dhcw",
    }
  }

  const answer =
    (status: number, body: unknown): RequestListener =>
    (_request, reply) => {
      reply.writeHead(status, { "Content-Type": "application/json" })
      reply.end(JSON.stringify(body))
    }

  it("writes the API's roadmaps as the snapshot, the directory made", async () => {
    const env = await apiEnv(answer(200, published))

    await syncRoadmaps({ env, argv: [], output })

    const written: unknown = JSON.parse(readFileSync(output, "utf8"))
    expect(written).toMatchObject([{ slug: "choose-pharmacy" }])
  })

  it.each<[string, RequestListener]>([
    ["a refusal", answer(404, { code: "request.not_found" })],
    ["no roadmaps", answer(200, { ...published, roadmaps: [] })],
    [
      "roadmaps the snapshot's checks refuse",
      answer(200, {
        ...published,
        roadmaps: [published.roadmaps[0], published.roadmaps[0]],
      }),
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
