// review.sh runs this inside a clean archive of T3, never in the Roadmaps workspace.
import assert from "node:assert/strict"
import { hash } from "node:crypto"
import {
  copyFileSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { dirname, resolve } from "node:path"
import { gunzipSync } from "node:zlib"

import * as NodeCrypto from "@effect/platform-node/NodeCrypto"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings"
import supported from "./supported.json" with { type: "json" }

const [, , commit, output] = process.argv
const write = (file, value) =>
  writeFileSync(
    resolve(output, file),
    typeof value === "string" ? value : JSON.stringify(value),
  )

// Some server source imports are workspace dev dependencies. Resolve from the same archive.
for (const manifest of globSync("packages/*/package.json")) {
  const { name } = JSON.parse(readFileSync(manifest))
  if (!name) continue
  const dest = resolve("node_modules", name)
  if (existsSync(dest)) continue
  mkdirSync(dirname(dest), { recursive: true })
  symlinkSync(resolve(dirname(manifest)), dest)
}

const { buildBase, t3SystemAppend } = await import("./mcp-tool-use/run.ts")
const profile = {
  model: "claude-sonnet-5-5",
  keepUserInstructions: false,
  subagent: false,
  forge: true,
  deviceAccess: false,
  browserAccess: true,
  agentFeedback: DEFAULT_SERVER_SETTINGS.agentFeedback.mode,
}
const template = "evals/mcp-tool-use/templates/claude.json.gz"
const bytes = readFileSync(template)
const { request } = JSON.parse(gunzipSync(bytes))
const { t3 } = buildBase(request.provider_native, profile)
const names = new Map(
  t3.map(({ name, description, input_schema: inputSchema }) => {
    assert.match(name, /^mcp__t3-code__/)
    const short = name.slice("mcp__t3-code__".length)
    return [short, { name: short, description, inputSchema }]
  }),
)
assert.equal(names.size, t3.length, "Duplicate upstream tool")
const tools = supported.map((name) => {
  assert(names.has(name), `Missing supported tool: ${name}`)
  return names.get(name)
})
const instructions = t3SystemAppend(
  profile.model,
  profile.deviceAccess,
  profile.browserAccess,
  profile.agentFeedback,
)
write("instructions.txt", instructions)
write("tools.json", tools)
const manifest = {
  repository: "https://github.com/pingdotgg/t3code",
  commit,
  template,
  templateSha256: hash("sha256", bytes),
  profile,
  unsupported: [...names.keys()]
    .filter((name) => !supported.includes(name))
    .sort(),
}
copyFileSync("LICENSE", resolve(output, "LICENSE.txt"))

// Reuse the eval's in-process server, scopes and mocks for the real delegate_task
// handler. A recording failure replaces the last service. No work can be started.
const harness = "evals/mcp-tool-use/backgroundWait.ts"
const original = readFileSync(harness, "utf8")
const replaceOnce = (source, from, to) => {
  assert.equal(source.split(from).length, 2, `Review changed T3 setup: ${from}`)
  return source.replace(from, to)
}
const delegate = replaceOnce(
  original,
  'tool.tool.name === "t3_background_wait"',
  'tool.tool.name === "delegate_task"',
)
const recorded = replaceOnce(
  delegate,
  "Layer.mock(OrchestratorMcpService.OrchestratorMcpService)({})",
  `Layer.mock(OrchestratorMcpService.OrchestratorMcpService)({
  delegateTask: (_, input) => {
    seen.push(input)
    return Effect.fail(new OrchestratorMcpFailure({code:"invalid_request", message:"sentinel"}))
  }
})`,
)
writeFileSync(
  "evals/mcp-tool-use/recordDelegate.ts",
  `import {OrchestratorMcpFailure} from "../../packages/contracts/src/orchestratorMcp.ts"
export const seen = []
${recorded}`,
)
const { makeBackgroundWait } = await import("./mcp-tool-use/backgroundWait.ts")
const { makeBackgroundWait: makeDelegate, seen } =
  await import("./mcp-tool-use/recordDelegate.ts")

const task = "Review"
const target = { providerInstanceId: "codex", model: "gpt-6.3-astra" }
const probes = Effect.gen(function* () {
  const call = yield* makeDelegate([])
  const delegation = []
  for (const input of [
    { task, target: { ...target, options: { reasoningEffort: "high" } } },
    { task, target: { ...target, effort: "high" } },
    { task, typo: true },
    {},
  ]) {
    seen.length = 0
    const reply = yield* call(input)
    assert(reply.isError)
    assert.equal(seen.length, Number(reply.text.includes("sentinel")))
    delegation.push({ input, forwarded: seen[0], ...reply })
  }
  const wait = yield* makeBackgroundWait(["shell-1"])
  const waits = []
  for (const taskIds of [["shell-1"], ["missing"], ["shell-1", "missing"]]) {
    waits.push({ taskIds, ...(yield* wait({ taskIds })) })
  }
  return { delegation, waits }
})
const observed = await Effect.runPromise(
  probes.pipe(
    Effect.scoped,
    Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  ),
)
write("probes.json", observed)
write("pin.json", {
  ...manifest,
  contractSha256: hash(
    "sha256",
    JSON.stringify({ manifest, instructions, tools, probes: observed }),
  ),
})
