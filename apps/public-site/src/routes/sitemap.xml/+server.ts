import { roadmaps } from "../../lib/roadmaps"
import { buildSitemapXml } from "../../lib/site-meta"
import type { RequestHandler } from "./$types"

export const prerender = true
export const trailingSlash = "never"

export const GET: RequestHandler = () =>
  new Response(buildSitemapXml(roadmaps), {
    headers: { "content-type": "application/xml; charset=utf-8" },
  })
