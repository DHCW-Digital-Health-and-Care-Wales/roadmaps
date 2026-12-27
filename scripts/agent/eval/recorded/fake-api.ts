import { createServer, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"

/** What the model says to one request: a tool call or words, perhaps after a thought, an API error, or nothing at all. */
export type Answer =
  | { thought?: string; text: string }
  | { thought?: string; tool: string; input: object }
  | {
      status: number
      headers?: Readonly<Record<string, string>>
      message?: string
      /** Google's own word for the cause. */
      reason?: string
    }
  | "hang"
type Told = Exclude<Answer, "hang" | { status: number }>
type Failure = Extract<Answer, { status: number }>

/** How a provider answers a request, the `count`th. */
interface Dialect {
  events: (told: Told, count: number) => readonly object[]
  error: (failure: Failure) => object
}

/** A stand-in for each provider's API, so that the real CLIs can be recorded without an account. */
export async function fakeApi(answers: readonly Answer[]) {
  const left = [...answers]
  let count = 0
  const server = createServer((request, response) => {
    request.resume()
    const { url = "" } = request
    const dialect = url.startsWith("/v1/messages")
      ? claude
      : url.includes(":streamGenerateContent") && gemini
    if (!dialect) {
      response.writeHead(404).end("{}")
      return
    }
    const answer = left.shift() ?? { text: "Nothing to add." }
    if (answer !== "hang") reply(response, dialect, answer, ++count)
  })
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready))
  const { port } = server.address() as AddressInfo
  const close = () => {
    server.closeAllConnections()
    server.close()
  }
  return { url: `http://127.0.0.1:${String(port)}`, close }
}

function reply(
  response: ServerResponse,
  { events, error }: Dialect,
  answer: Told | Failure,
  count: number,
) {
  if ("status" in answer) {
    const headers = { "content-type": "application/json", ...answer.headers }
    response.writeHead(answer.status, headers)
    response.end(JSON.stringify(error(answer)))
    return
  }
  response.writeHead(200, { "content-type": "text/event-stream" })
  for (const event of events(answer, count)) {
    if ("type" in event) response.write(`event: ${String(event.type)}\n`)
    response.write(`data: ${JSON.stringify(event)}\n\n`)
  }
  response.end()
}

const claude: Dialect = {
  events(told, count) {
    const { thought } = told
    const id = `toolu_${String(count)}`
    const blocks = [
      ...(thought
        ? [
            {
              block: { type: "thinking", thinking: "", signature: "" },
              delta: { type: "thinking_delta", thinking: thought },
            },
          ]
        : []),
      "tool" in told
        ? {
            block: { type: "tool_use", id, name: told.tool, input: {} },
            delta: {
              type: "input_json_delta",
              partial_json: JSON.stringify(told.input),
            },
          }
        : {
            block: { type: "text", text: "" },
            delta: { type: "text_delta", text: told.text },
          },
    ]
    return [
      {
        type: "message_start",
        message: {
          id: `msg_${String(count)}`,
          type: "message",
          role: "assistant",
          model: "claude-opus-5-6",
          content: [],
          stop_reason: null,
          usage: { input_tokens: 1000, output_tokens: 1 },
        },
      },
      ...blocks.flatMap(({ block, delta }, index) => [
        { type: "content_block_start", index, content_block: block },
        { type: "content_block_delta", index, delta },
        { type: "content_block_stop", index },
      ]),
      {
        type: "message_delta",
        delta: { stop_reason: "tool" in told ? "tool_use" : "end_turn" },
        usage: { output_tokens: 100 },
      },
      { type: "message_stop" },
    ]
  },
  error: ({ status, message = "Out of order" }) => ({
    type: "error",
    error: {
      type: status === 429 ? "rate_limit_error" : "api_error",
      message,
    },
  }),
}

const gemini: Dialect = {
  events(told) {
    const { thought } = told
    const parts = [
      ...(thought ? [{ text: thought, thought: true }] : []),
      "tool" in told
        ? { functionCall: { name: told.tool, args: told.input } }
        : { text: told.text },
    ]
    return [
      {
        candidates: [
          { content: { role: "model", parts }, finishReason: "STOP" },
        ],
        usageMetadata: {
          promptTokenCount: 1000,
          cachedContentTokenCount: 400,
          candidatesTokenCount: 100,
          totalTokenCount: 1100,
        },
        modelVersion: "gemini-4-neon",
      },
    ]
  },
  error: ({ status, message = "Out of order", reason }) => ({
    error: {
      code: status,
      message,
      status: status === 429 ? "RESOURCE_EXHAUSTED" : "UNAVAILABLE",
      details: [
        {
          "@type": "type.googleapis.com/google.rpc.ErrorInfo",
          domain: "cloudcode-pa.googleapis.com",
          reason,
        },
      ],
    },
  }),
}
