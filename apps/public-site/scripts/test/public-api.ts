/**
 * Test support for the public read API's answer (`ROADMAPS_SOURCE=api`): typed
 * answers to build cases from, and a real HTTP server on 127.0.0.1 to give them, so
 * the read is tested through `fetch` itself.
 */
import { createServer, type RequestListener } from "node:http"
import type { AddressInfo } from "node:net"
import type {
  LocalisedTextResponse,
  PublicRoadmapItemResponse,
  PublicRoadmapResponse,
  PublicRoadmapsResponse,
} from "@roadmaps/api-types/public"

export const text = (
  en: string,
  cy: string | null = null,
): LocalisedTextResponse => ({ en, cy })

/** A card under Now with no optional field set, `extra` laid over it. */
export const item = (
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

/** A published roadmap with no optional field set, `extra` laid over it. */
export const roadmap = (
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

/** Tenant `dhcw`'s answer, with a licence the site must not use. */
export const answer = (
  roadmaps: PublicRoadmapResponse[] = [roadmap("choose-pharmacy")],
): PublicRoadmapsResponse => ({
  tenant: { slug: "dhcw", name: text("Digital Health and Care Wales") },
  licence: {
    name: text("A licence the site does not use"),
    url: text("https://licence.example/"),
  },
  roadmaps,
})

/** Answers every request with `body` as JSON. */
export const json =
  (
    body: unknown,
    { status = 200, type = "application/json" } = {},
  ): RequestListener =>
  (_request, reply) => {
    reply.writeHead(status, { "Content-Type": type })
    reply.end(JSON.stringify(body))
  }

export interface LocalApi {
  /** `http://127.0.0.1:<port>`, as `ROADMAPS_API_ORIGIN` takes it. */
  origin: string
  /** Tenant `dhcw`'s public read on this server. */
  url: URL
  close: () => Promise<void>
}

/** Serves `handler` on a free port of 127.0.0.1 until `close()`. */
export async function serveApi(handler: RequestListener): Promise<LocalApi> {
  const server = createServer(handler)
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo
  const origin = `http://127.0.0.1:${String(port)}`
  return {
    origin,
    url: new URL("/api/v1/public/dhcw/roadmaps", origin),
    close: async () => {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    },
  }
}
