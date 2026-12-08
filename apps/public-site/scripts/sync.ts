/**
 * Reads the roadmaps from the source `ROADMAPS_SOURCE` names (scripts/sync-source.ts)
 * and writes them to the snapshot, `.data/roadmaps.json`, only once they pass its
 * schema (scripts/roadmap-schema.ts). The file is replaced whole by a rename, so a
 * failed or interrupted sync leaves the last snapshot as it was.
 *
 * The API's reader is loaded only when the API is the source: it needs
 * `@roadmaps/api-types`' own dependencies, which product-roadmaps' deploy, reading the
 * sheet, does not install (scripts/ci/deploy-install-check.sh); `pnpm site:build`
 * type-checks the app alone for the same reason.
 */
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs"
import type { Roadmap } from "../src/lib/types.ts"
import { validateSnapshot } from "./roadmap-schema.ts"
import { fetchSheetRoadmaps } from "./sheet-roadmaps.ts"
import { readSyncSource } from "./sync-source.ts"

/** Writes `json` to `output` through a file beside it, so readers never see part of it. */
function replaceFile(output: URL, json: string) {
  mkdirSync(new URL("./", output), { recursive: true })
  const temporary = new URL(`${output.href}.${String(process.pid)}.tmp`)
  try {
    writeFileSync(temporary, json, { flag: "wx" })
    renameSync(temporary, output)
  } finally {
    rmSync(temporary, { force: true })
  }
}

/** Syncs the snapshot at `output`, returning the roadmaps written; throws on any failure. */
export async function syncRoadmaps({
  env,
  argv,
  output,
}: {
  env: NodeJS.ProcessEnv
  argv: readonly string[]
  output: URL
}): Promise<Roadmap[]> {
  const source = readSyncSource(env, argv)
  const roadmaps =
    source.kind === "api"
      ? await (
          await import("./api-roadmaps.ts")
        ).fetchApiRoadmaps(source.url, source.tenantSlug)
      : await fetchSheetRoadmaps(source)
  const json = `${JSON.stringify(roadmaps, null, 2)}\n`
  validateSnapshot(JSON.parse(json))
  replaceFile(output, json)
  return roadmaps
}
