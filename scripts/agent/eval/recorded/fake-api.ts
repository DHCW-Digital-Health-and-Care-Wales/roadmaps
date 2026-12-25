import { createServer } from "node:http"
import type { AddressInfo } from "node:net"

/** What the model says to one request: words, a tool call, an API error, or nothing at all. */
export type Answer =
  | { text: string }
  | { tool: string; input: object }
  | { status: number; headers?: Readonly<Record<string, string>> }
  | "hang"

/** A stand-in for Claude's API, so that the real CLI can be recorded without an account. */
export async function fakeApi(answers: readonly Answer[]) {
  const left = [...answers]
  let count = 0
  const server = createServer((request, response) => {
    request.resume()
    if (!request.url?.startsWith("/v1/messages")) {
      response.writeHead(404).end("{}")
      return
    }
    const answer = left.shift() ?? { text: "Nothing to add." }
    if (answer === "hang") return
    if ("status" in answer) {
      const { status, headers } = answer
      response.writeHead(status, {
        ...{ "content-type": "application/json", ...headers },
      })
      const type = status === 429 ? "rate_limit_error" : "api_error"
      const error = { type, message: "Out of order" }
      response.end(JSON.stringify({ type: "error", error }))
      return
    }
    count += 1
    const [block, delta] =
      "tool" in answer
        ? [
            {
              ...{ type: "tool_use", id: `toolu_${String(count)}` },
              ...{ name: answer.tool, input: {} },
            },
            {
              type: "input_json_delta",
              partial_json: JSON.stringify(answer.input),
            },
          ]
        : [
            { type: "text", text: "" },
            { type: "text_delta", text: answer.text },
          ]
    const events = [
      {
        type: "message_start",
        message: {
          ...{ id: `msg_${String(count)}`, type: "message", role: "assistant" },
          ...{ model: "claude-opus-5-6", content: [], stop_reason: null },
          usage: { input_tokens: 1000, output_tokens: 1 },
        },
      },
      { type: "content_block_start", index: 0, content_block: block },
      { type: "content_block_delta", index: 0, delta },
      { type: "content_block_stop", index: 0 },
      {
        type: "message_delta",
        delta: { stop_reason: "tool" in answer ? "tool_use" : "end_turn" },
        usage: { output_tokens: 100 },
      },
      { type: "message_stop" },
    ]
    response.writeHead(200, { "content-type": "text/event-stream" })
    for (const event of events)
      response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    response.end()
  })
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready))
  const { port } = server.address() as AddressInfo
  const close = () => {
    server.closeAllConnections()
    server.close()
  }
  return { url: `http://127.0.0.1:${String(port)}`, close }
}
