import { HttpResponse } from "msw"

/** Builds a Roadmaps API error envelope response for MSW boundary tests. */
export function errorEnvelope(status: number, code: string): Response {
  return HttpResponse.json({ detail: "d", code, params: {} }, { status })
}
