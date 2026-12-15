import { error } from "@sveltejs/kit"
import { roadmapJson } from "../../../lib/roadmap-data"
import { roadmaps } from "../../../lib/roadmaps"
import type { EntryGenerator, RequestHandler } from "./$types"

export const prerender = true
export const trailingSlash = "never"

export const entries: EntryGenerator = () =>
  roadmaps.map(({ slug }) => ({ slug }))

export const GET: RequestHandler = ({ params }) => {
  const roadmap = roadmaps.find((r) => r.slug === params.slug)
  if (!roadmap) {
    error(404, "Not found")
  }
  return new Response(roadmapJson(roadmap), {
    headers: { "content-type": "application/json; charset=utf-8" },
  })
}
