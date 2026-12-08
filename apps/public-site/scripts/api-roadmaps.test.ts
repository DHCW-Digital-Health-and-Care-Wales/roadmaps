import { createServer, type IncomingMessage, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import type {
  PublicRoadmapItemResponse,
  PublicRoadmapResponse,
  PublicRoadmapsResponse,
} from "@roadmaps/api-types/public"
import { afterEach, describe, expect, it } from "vitest"
import { DEFAULT_COLOUR } from "../src/lib/types.ts"
import { API_LIMITS, fetchApiRoadmaps, toSnapshot } from "./api-roadmaps.ts"
import { validateSnapshot } from "./roadmap-schema.ts"

const text = (en: string, cy: string | null = null) => ({ en, cy })

const cardiff = {
  code: "CAVUHB",
  shortName: "Cardiff and Vale",
  name: text(
    "Cardiff and Vale University Health Board",
    "Bwrdd Iechyd Prifysgol Caerdydd a’r Fro",
  ),
  national: false,
}
const national = {
  code: "National",
  shortName: "All Wales",
  name: text("All Wales (national)", "Cymru gyfan (cenedlaethol)"),
  national: true,
}

const item = (
  title: string,
  extra: Partial<PublicRoadmapItemResponse> = {},
): PublicRoadmapItemResponse => ({
  title: text(title),
  description: null,
  expectedOutcome: null,
  phase: null,
  details: null,
  placement: "now",
  tags: [],
  organisations: [],
  ...extra,
})

const roadmap = (
  slug: string,
  extra: Partial<PublicRoadmapResponse> = {},
): PublicRoadmapResponse => ({
  slug,
  title: text("Choose Pharmacy", "Dewis Fferyllfa"),
  category: null,
  family: null,
  statusLabel: null,
  lastUpdated: null,
  publishedAt: "2026-12-01T10:00:00Z",
  vision: null,
  serviceDescription: null,
  productLead: null,
  items: [],
  ...extra,
})

const response = (
  roadmaps: PublicRoadmapResponse[] = [roadmap("choose-pharmacy")],
): PublicRoadmapsResponse => ({
  tenant: { slug: "dhcw", name: text("Digital Health and Care Wales") },
  licence: {
    name: text("A licence the site does not use"),
    url: text("https://licence.example/"),
  },
  roadmaps,
})

describe("toSnapshot", () => {
  it("maps a roadmap's meta, with its family's colour", () => {
    const [mapped] = toSnapshot(
      response([
        roadmap("choose-pharmacy", {
          category: {
            key: "gp-community-services",
            name: text("GP & Community Services", "Meddygon Teulu"),
            position: 2,
          },
          family: { name: text("Pharmacy", "Fferylliaeth"), colour: "#00a3a1" },
          statusLabel: text("Live", "Byw"),
          lastUpdated: "2026-11-30",
          vision: text("A vision"),
          serviceDescription: text("A service", "Gwasanaeth"),
          productLead: "Alex Jones",
        }),
      ]),
    )

    expect(mapped).toMatchObject({
      slug: "choose-pharmacy",
      sheetName: "choose-pharmacy",
      meta: {
        title: { en: "Choose Pharmacy", cy: "Dewis Fferyllfa" },
        category: {
          key: "gp-community-services",
          name: { en: "GP & Community Services", cy: "Meddygon Teulu" },
          position: 2,
        },
        family: { en: "Pharmacy", cy: "Fferylliaeth" },
        statusLabel: { en: "Live", cy: "Byw" },
        lastUpdated: "2026-11-30",
        colour: "#00a3a1",
        vision: { en: "A vision", cy: "" },
        serviceDescription: { en: "A service", cy: "Gwasanaeth" },
        productLead: "Alex Jones",
      },
    })
  })

  it("gives a roadmap with no family the default colour, and empty text for what it lacks", () => {
    const [mapped] = toSnapshot(response())

    expect(mapped?.meta).toEqual({
      title: { en: "Choose Pharmacy", cy: "Dewis Fferyllfa" },
      category: null,
      family: { en: "", cy: "" },
      statusLabel: { en: "", cy: "" },
      lastUpdated: "",
      colour: DEFAULT_COLOUR,
      vision: { en: "", cy: "" },
      serviceDescription: { en: "", cy: "" },
      productLead: "",
    })
  })

  it("places each item by its placement, in the order the API gives", () => {
    const [mapped] = toSnapshot(
      response([
        roadmap("a", {
          items: [
            item("First now"),
            item("Later", { placement: "later" }),
            item("Second now"),
            item("Dropped", { placement: "not-doing" }),
          ],
        }),
      ]),
    )

    const titles = (placement: keyof NonNullable<typeof mapped>["items"]) =>
      mapped?.items[placement].map((entry) => entry.title.en)
    expect(titles("now")).toEqual(["First now", "Second now"])
    expect(titles("next")).toEqual([])
    expect(titles("later")).toEqual(["Later"])
    expect(titles("not-doing")).toEqual(["Dropped"])
    expect(titles("recently-delivered")).toEqual([])
  })

  it("maps an item's text, tags and organisations, leaving out what it lacks", () => {
    const [mapped] = toSnapshot(
      response([
        roadmap("a", {
          items: [
            item("Full", {
              description: text("What", "Beth"),
              expectedOutcome: text("Why"),
              phase: text("Beta", "Beta"),
              tags: [{ name: text("Apps", "Apiau") }],
              organisations: [national, cardiff],
            }),
            item("Bare"),
          ],
        }),
      ]),
    )

    expect(mapped?.items.now).toEqual([
      {
        title: { en: "Full", cy: "" },
        description: { en: "What", cy: "Beth" },
        outcome: { en: "Why", cy: "" },
        phase: { en: "Beta", cy: "Beta" },
        tags: [{ en: "Apps", cy: "Apiau" }],
        organisations: ["National", "CAVUHB"],
      },
      { title: { en: "Bare", cy: "" }, description: { en: "", cy: "" } },
    ])
  })

  it("lists each organisation its items name once, its short name English alone", () => {
    const [mapped] = toSnapshot(
      response([
        roadmap("a", {
          items: [
            item("One", { organisations: [cardiff] }),
            item("Two", { organisations: [national, cardiff] }),
          ],
        }),
      ]),
    )

    expect(mapped?.organisations).toEqual([
      {
        code: "CAVUHB",
        shortName: { en: "Cardiff and Vale", cy: "" },
        name: {
          en: "Cardiff and Vale University Health Board",
          cy: "Bwrdd Iechyd Prifysgol Caerdydd a’r Fro",
        },
        national: false,
      },
      {
        code: "National",
        shortName: { en: "All Wales", cy: "" },
        name: { en: "All Wales (national)", cy: "Cymru gyfan (cenedlaethol)" },
        national: true,
      },
    ])
  })

  it.each([
    [
      "reads each language's outline on its own",
      text("Plan\n- Build\n-- Test", "Cynllun\n- Adeiladu"),
      {
        en: [
          { text: "Plan", level: 0 },
          { text: "Build", level: 1 },
          { text: "Test", level: 2 },
        ],
        cy: [
          { text: "Cynllun", level: 0 },
          { text: "Adeiladu", level: 1 },
        ],
      },
    ],
    [
      "settles levels the canonical text does not allow",
      text("- First\n--- Deep\n\n   \nLast"),
      {
        en: [
          { text: "First", level: 0 },
          { text: "Deep", level: 1 },
          { text: "Last", level: 0 },
        ],
        cy: [],
      },
    ],
    ["has no details for blank English", text(" \n-"), undefined],
  ])("%s", (_case, details, expected) => {
    const [mapped] = toSnapshot(
      response([roadmap("a", { items: [item("One", { details })] })]),
    )

    expect(mapped?.items.now[0]?.details).toEqual(expected)
  })

  it("makes a snapshot the schema admits, with no licence", () => {
    const snapshot = toSnapshot(
      response([
        roadmap("a", {
          family: { name: text("F"), colour: "#123456" },
          items: [
            item("One", {
              organisations: [cardiff],
              details: text("Plan\n- Build"),
              tags: [{ name: text("T") }],
            }),
          ],
        }),
        roadmap("b"),
      ]),
    )

    expect(validateSnapshot(JSON.parse(JSON.stringify(snapshot)))).toEqual(
      snapshot,
    )
    expect(JSON.stringify(snapshot)).not.toContain("licence")
  })
})

describe("fetchApiRoadmaps", () => {
  type Handler = (
    request: IncomingMessage,
    reply: import("node:http").ServerResponse,
  ) => void
  let server: Server | undefined

  afterEach(async () => {
    const running = server
    server = undefined
    if (!running) return
    running.closeAllConnections()
    await new Promise((resolve) => running.close(resolve))
  })

  /** Serves `handler` on 127.0.0.1, returning the read's URL there. */
  async function serve(handler: Handler): Promise<URL> {
    server = createServer(handler)
    await new Promise<void>((resolve) =>
      server?.listen(0, "127.0.0.1", resolve),
    )
    const { port } = server.address() as AddressInfo
    return new URL(
      `http://127.0.0.1:${String(port)}/api/v1/public/dhcw/roadmaps`,
    )
  }

  const json =
    (body: unknown, type = "application/json"): Handler =>
    (_request, reply) => {
      reply.writeHead(200, { "Content-Type": type })
      reply.end(JSON.stringify(body))
    }

  const limits = { timeoutMs: 300, maxBytes: 4096 }

  it("reads the tenant's roadmaps, asking for JSON", async () => {
    let accept: string | undefined
    const url = await serve((request, reply) => {
      accept = request.headers.accept
      json(response(), "application/json; charset=utf-8")(request, reply)
    })

    const roadmaps = await fetchApiRoadmaps(url, "dhcw", limits)

    expect(roadmaps.map((r) => r.slug)).toEqual(["choose-pharmacy"])
    expect(accept).toBe("application/json")
  })

  it("bounds the read at 15 seconds and 10 MiB", () => {
    expect(API_LIMITS).toEqual({
      timeoutMs: 15_000,
      maxBytes: 10 * 1024 * 1024,
    })
  })

  it.each<[string, Handler, RegExp]>([
    [
      "a redirect",
      (_request, reply) => {
        reply.writeHead(302, { Location: "/elsewhere" })
        reply.end()
      },
      /reach/,
    ],
    [
      "a 404",
      (_request, reply) => {
        reply.writeHead(404, { "Content-Type": "application/json" })
        reply.end('{"code":"request.not_found"}')
      },
      /404/,
    ],
    [
      "a 503",
      (_request, reply) => {
        reply.writeHead(503, { "Content-Type": "application/json" })
        reply.end("{}")
      },
      /503/,
    ],
    ["HTML", json(response(), "text/html"), /JSON/],
    ["JSON-like text", json(response(), "application/jsonx"), /JSON/],
    [
      "no content type",
      (_request, reply) => {
        reply.writeHead(200)
        reply.end(JSON.stringify(response()))
      },
      /JSON/,
    ],
    [
      "malformed JSON",
      (_request, reply) => {
        reply.writeHead(200, { "Content-Type": "application/json" })
        reply.end('{"roadmaps": [')
      },
      /JSON/,
    ],
    [
      "a body that is not UTF-8",
      (_request, reply) => {
        reply.writeHead(200, { "Content-Type": "application/json" })
        reply.end(Buffer.from([0x22, 0xff, 0x22]))
      },
      /JSON/,
    ],
    [
      "a schema violation",
      json({ ...response(), roadmaps: [{ slug: "a" }] }),
      /schema/,
    ],
    ["no published roadmap", json(response([])), /No published roadmaps/],
    [
      "another tenant's roadmaps",
      json({ ...response(), tenant: { slug: "other", name: text("Other") } }),
      /tenant/,
    ],
    [
      "a body over the byte cap, with no length given",
      (_request, reply) => {
        reply.writeHead(200, { "Content-Type": "application/json" })
        reply.write(`{"pad":"${"x".repeat(3000)}`)
        reply.write(`${"x".repeat(3000)}"}`)
        reply.end()
      },
      /4096 bytes/,
    ],
    [
      "a body over the byte cap, its length given",
      (_request, reply) => {
        const body = `{"pad":"${"x".repeat(6000)}"}`
        reply.writeHead(200, {
          "Content-Type": "application/json",
          "Content-Length": String(body.length),
        })
        reply.end(body)
      },
      /4096 bytes/,
    ],
    ["no answer", () => undefined, /did not answer within/],
    [
      "a body that stalls",
      (_request, reply) => {
        reply.writeHead(200, { "Content-Type": "application/json" })
        reply.write('{"roadmaps": [')
      },
      /did not answer within/,
    ],
  ])("fails closed on %s", async (_case, handler, message) => {
    const url = await serve(handler)

    await expect(fetchApiRoadmaps(url, "dhcw", limits)).rejects.toThrow(message)
  })
})
