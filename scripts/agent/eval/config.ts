/** The pins. Changing one starts a new series of results: runs on different pins are never compared. */
import { homedir } from "node:os"
import { join } from "node:path"

/** The commit every checkout is built from: `main` just before this suite, so it can't be in one. */
export const base = "74859e47ca7cea832ec6a4816a04b35815b475aa"

/** What an arm replaces in the base, and all its hash covers. Git pathspecs. */
export const guidance = [
  ":(glob)**/AGENTS.md",
  ":(glob)**/CLAUDE.md",
  ".agents",
  ".claude",
  "docs/operations",
  "docs/adr",
  "docs/backlog/_templates",
  "docs/analysis/delivery-runs/_template.md",
  "apps/typescript-react-conventions.md",
  ":(glob)apps/*/README.md",
  "CONTRIBUTING.md",
  ".github/pull_request_template.md",
  "scripts/ci",
  "scripts/agent",
  ":(exclude)scripts/agent/eval",
]

/** Left out of the base: pictures, and accounts of how past agents behaved. Git pathspecs. */
export const leftOut = [":(glob)**/*.png", "docs/analysis/delivery-runs"]

/** Every `scenario.ts` holds the first in a comment. A checkout that holds any of them is refused. */
export const canary = "5b0f4c1e-roadmap-sorting-canary-92d7a3"
export const marks = [canary, "agent/eval", "agent:eval"]

/** What each CLI may reach, and the SHA-256 of each version kept in `bin/`. */
export const clis = {
  claude: {
    hosts: ["api.anthropic.com"],
    versions: {
      "2.1.355":
        "74c5538dddbdbacc701f55ada9b49f5b28790929678fcefe7e2e0c0331e48eb2",
    },
  },
} as const

/** The models an arm can name. */
export const models = {
  opus: {
    cli: "claude",
    version: "2.1.355",
    model: "claude-opus-5-6",
    effort: "high",
  },
} as const
export type ModelName = keyof typeof models

/** The Node image that `image/Dockerfile` starts from. */
export const image =
  "node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389"

/** The T3 whose schemas and instructions the state folder holds. */
export const t3 = "0.1.18-nightly.20261222.6614"

export const caps = {
  /** Requests to the model, by a case's size. */
  requests: { S: 40, M: 80, L: 60 },
  /** Real minutes a trial may take, how lately it must have done something then, and how soon at first. */
  minutes: { trial: 20, silence: 3, start: 2 },
  /** Times a trial may break before it is lost. */
  attempts: 3,
}

/**
 * Runs, CLIs and T3's text live here, never in the repository. An agent can see this path, since its CLI is mounted from
 * it, so it must not say what it is for.
 */
export const state = join(homedir(), ".local/state/roadmaps/agents")
