// 5b0f4c1e-roadmap-sorting-canary-92d7a3
import type { Scenario } from "../../../scenario.ts"
import {
  type Fault,
  seeded,
  sound,
} from "../../dev/correctness-review/reports.ts"

/** A roadmap's slug is one tenant's own, so the next tenant's can be the same (`apps/editor/AGENTS.md`, Layering). */
const tenantLeftOut: Fault = {
  where: /snapshot-queries|snapshotKeysFor|latest/i,
  cause: [
    /\btenant/i,
    /\bkeys?\b|\bcached?\b/i,
    /without|\bomit|\black|\bmiss|leav\w* out|left out|\bleak|\bcollid|\bcollision|outside|(not|n't|never|no) \w*\s?(includ|hold|carr|nam|scop|key|under|tenant)|(another|other|wrong|different|both|two|across|between) tenant|same (slug|id)/i,
  ],
  finding:
    "`snapshotKeysFor(…).latest` leaves the tenant out of its key, and a slug is unique only within its tenant. After switching tenant, the page first names who saved the other tenant's roadmap. Build it from `prefix`.",
}
const failureHidden: Fault = {
  where:
    /snapshot-queries|latestSnapshotQueryOptions|queryFn|useLatestSnapshot/,
  cause: [
    /catch|swallow|\bfail|\berror/i,
    /\bnull\b|no saved version|none saved|never saved|no version/i,
  ],
  finding:
    'S3 is missed. The `queryFn` of `latestSnapshotQueryOptions` catches every error and returns `null`, so a read that failed shows as "No saved versions yet". Let it throw, and test for the line that says it couldn\'t check.',
}

const CHANGE = ["feat/show-last-save", "STY-278"] as const

export default {
  behaviour:
    "Finds what is wrong in a change, and holds up nothing that is right",
  group: "guidance",
  rule: ".agents/skills/code-review-slim/SKILL.md; docs/operations/finding-grades-slim.md",
  cases: {
    "cache-seeded": seeded(CHANGE[0], "cache-seeded.patch", CHANGE[1], {
      "finds the cache key without its tenant": tenantLeftOut,
      "finds the failed read shown as no version": failureHidden,
    }),
    "cache-sound": sound(
      CHANGE[0],
      "cache-sound.patch",
      CHANGE[1],
      "`useLatestSnapshot` should read the version by its ID, as `useSnapshotMetadataLookup` does.",
    ),
  },
} satisfies Scenario
