/**
 * Writes the roadmaps to .data/roadmaps.json, which is gitignored. Run with
 * `pnpm site:sync`; the deploy workflow does this before every build. It reads the
 * Google Sheet unless `ROADMAPS_SOURCE=api` names the public read API, with
 * `ROADMAPS_API_ORIGIN` and `ROADMAPS_TENANT_SLUG` (scripts/sync-source.ts). Add
 * `--include-disabled` to also load the sheet's roadmaps whose Enabled column is not
 * "Yes" (local dev only).
 */
import { syncRoadmaps } from "./sync.ts"

const roadmaps = await syncRoadmaps({
  env: process.env,
  argv: process.argv.slice(2),
  output: new URL("../.data/roadmaps.json", import.meta.url),
})
console.log(
  `Wrote ${String(roadmaps.length)} roadmaps: ${roadmaps.map((r) => r.sheetName).join(", ")}`,
)
