import { hash } from "node:crypto"
import { readFileSync } from "node:fs"

import { t3Text } from "./config.ts"
import pin from "./t3/baseline/pin.json" with { type: "json" }
import probes from "./t3/baseline/probes.json" with { type: "json" }
import tools from "./t3/baseline/tools.json" with { type: "json" }
import supported from "./t3/supported.json" with { type: "json" }

/** Detect partial upgrades even on a machine without T3. */
export function verifyT3(source = pin, recorded = probes) {
  const { contractSha256, ...manifest } = source
  const instructions = readFileSync(t3Text("instructions.md"), "utf8")
  const contract = JSON.stringify({
    manifest,
    instructions,
    tools,
    probes: recorded,
  })
  if (
    !/^[0-9a-f]{40}$/.test(manifest.commit) ||
    hash("sha256", contract) !== contractSha256 ||
    tools.length !== supported.length ||
    tools.some(({ name }, index) => name !== supported[index])
  )
    throw new Error("Incomplete T3 baseline. See README.md, Move the pins.")
  return { instructions, tools, digest: contractSha256 }
}
