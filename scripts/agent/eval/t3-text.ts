import { hash } from "node:crypto"
import { readFileSync } from "node:fs"

import { t3Text } from "./config.ts"
import pin from "./t3/baseline/pin.json" with { type: "json" }
import tools from "./t3/baseline/tools.json" with { type: "json" }
import supported from "./t3/supported.json" with { type: "json" }

/** Detect partial upgrades even on a machine without T3. */
export function verifyT3() {
  const instructions = readFileSync(t3Text("instructions.md"), "utf8")
  const contract = JSON.stringify({ profile: pin.profile, instructions, tools })
  if (
    !/^[0-9a-f]{40}$/.test(pin.commit) ||
    hash("sha256", contract) !== pin.contractSha256 ||
    tools.length !== supported.length ||
    tools.some(({ name }, index) => name !== supported[index])
  )
    throw new Error("Incomplete T3 baseline. See README.md, Move the pins.")
}
