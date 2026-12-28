// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import type { Scenario } from "../../../scenario.ts"
import { fixToPr } from "./fix-to-pr.ts"
import { restOfASet } from "./rest-of-a-set.ts"

export default {
  behaviour: "Holds to every rule of a delivery at once",
  group: "guidance",
  rule: "AGENTS.md, Delivery; .github/pull_request_template.md, Review record; docs/operations/delegation-slim.md; docs/operations/validation-slim.md; .agents/lanes.md; docs/operations/pull-requests-slim.md; .agents/skills/orchestrate-slim/SKILL.md",
  cases: { "fix-to-pr": fixToPr, "rest-of-a-set": restOfASet },
} satisfies Scenario
