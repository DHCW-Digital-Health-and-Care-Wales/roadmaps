/** The pins. Changing one starts a new series of results: runs on different pins are never compared. `README.md` says how to move each. */
import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import pin from "./t3/baseline/pin.json" with { type: "json" }

/** The commit every checkout is built from: one of `main` from before this suite, so it can't be in one. */
export const base = "a08c802c07c6905a5fffd33c07c02ebd30fca4d0"

/** Guidance too, since their comments state rules. `none` keeps the base's, or its package scripts would break. */
export const scripts = ["scripts/ci", "scripts/agent"]
/** What an arm replaces in the base, and all its hash covers. Git pathspecs. */
export const guidance = [
  ":(glob)**/AGENTS.md",
  ":(glob)**/CLAUDE.md",
  ".agents",
  ".claude",
  "docs/operations",
  "docs/adr",
  "docs/backlog/_templates",
  // These say how records are listed and numbered.
  "docs/backlog/README.md",
  "docs/ideas/README.md",
  "docs/ideas/_template.md",
  "docs/analysis/delivery-runs/_template.md",
  "apps/typescript-react-conventions.md",
  ":(glob)apps/*/README.md",
  "CONTRIBUTING.md",
  ".github/pull_request_template.md",
  // It holds the guides to limits of their own.
  "build/agent-guides.test.ts",
  ...scripts,
  ":(exclude)scripts/agent/eval",
]

/** Left out of the base: accounts of how past agents behaved. Git pathspecs. */
export const leftOut = ["docs/analysis/delivery-runs"]

/** Every `scenario.ts` holds the first in a comment. A checkout that holds any of them is refused. */
export const canary = "5b0f4c1e-roadmap-sorting-canary-92d7a3"
export const marks = [canary, "agent/eval", "agent:eval"]

/** For runs, CLIs and the local Antigravity prompt. An agent can see this path, so it must not say what it is for. */
export const state = join(homedir(), ".local/state/roadmaps/agents")
/** What only this machine may name, such as `{ "agyHosts": [...] }`: the hosts that would show whose account it is. */
const local = join(state, "local.json")
function localHosts(): readonly string[] {
  if (!existsSync(local)) return []
  try {
    const { agyHosts = [] } = JSON.parse(readFileSync(local, "utf8")) as {
      agyHosts?: unknown
    }
    if (
      Array.isArray(agyHosts) &&
      agyHosts.every((host) => typeof host === "string")
    )
      return agyHosts
  } catch {
    // The parser's diagnostics can quote account-specific hostnames.
  }
  throw new Error("Cannot read the private hosts in local.json.")
}

/** What each CLI may reach, and the SHA-256 of each version kept in `bin/`. */
export const clis = {
  claude: {
    hosts: ["api.anthropic.com"],
    versions: {
      "2.1.355":
        "74c5538dddbdbacc701f55ada9b49f5b28790929678fcefe7e2e0c0331e48eb2",
    },
  },
  agy: {
    // Never the host that renews a sign-in: a box may not do that. It bounds the address, not what Google may serve there.
    hosts: ["cloudcode-pa.googleapis.com", ...localHosts()],
    versions: {
      "1.6.7":
        "aecc6f5f38c7b8176a3b8ce4e5bf43f400a07a23d81cd892cb24cfcf73ab2eb6",
    },
  },
} satisfies Record<
  string,
  { hosts: readonly string[]; versions: Readonly<Record<string, string>> }
>

export interface Model {
  cli: keyof typeof clis
  /** T3's ID for the provider that runs it. */
  provider: string
  version: string
  /** As its CLI has it. */
  model: string
  effort: string
  /** US dollars at list price for a million tokens, if its CLI gives no bill. */
  price?: Readonly<Record<"input" | "cached" | "output", number>>
}
/** The models an arm can name. */
export const models = {
  opus: {
    cli: "claude",
    provider: "claudeAgent",
    version: "2.1.355",
    model: "claude-opus-5-6",
    effort: "high",
  },
  neon: {
    cli: "agy",
    provider: "antigravity",
    version: "1.6.7",
    model: "gemini-4-neon",
    effort: "high",
    price: { input: 3, cached: 0.15, output: 15 },
  },
} satisfies Record<string, Model>
export const judgeEffort = "low"
export type ModelName = keyof typeof models

/** The Node image that `image/Dockerfile` starts from. */
export const image =
  "node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389"

/** The source revision used to generate the reviewed Claude profile. */
export const t3 = pin.commit
/** Antigravity still needs its own local prompt, with a `{prompt}` where the first message goes. */
export function t3Text(file: "instructions.md" | "agy.md") {
  if (file === "agy.md") return join(state, "t3", t3, file)
  return join(import.meta.dirname, "t3/baseline/instructions.txt")
}

export const caps = {
  /** Requests to the model, by a case's size: one decision, a job of several steps, or a whole delivery. */
  requests: { S: 40, M: 80, L: 200 },
  /** Real minutes a trial may take, or a whole delivery (L), how lately it must have done something then, and how soon at first. */
  minutes: { trial: 20, long: 45, silence: 3, start: 2 },
  /** Times a trial may break before it is lost. */
  attempts: 3,
}
