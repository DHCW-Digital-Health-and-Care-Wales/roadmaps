import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import {
  type PublicRoadmapsResponse,
  zPublicRoadmapsResponse,
} from "@roadmaps/api-types/public"

const execFileAsync = promisify(execFile)

const API_SCRIPT = fileURLToPath(
  new URL("../../../../../api/scripts/api.sh", import.meta.url),
)

/**
 * Reads `GET /api/v1/public/{tenantSlug}/roadmaps` through `apps/api/scripts/api.sh
 * public-read-e2e` (`ROADMAPS_SERVE_MODE=public` as `roadmaps_site_reader_login` over
 * `roadmaps_e2e`; `ADR-015` Roles, `ADR-019` public read, `STY-218` S5, D1), validating
 * the response against the generated `@roadmaps/api-types/public` contract.
 */
export async function readPublicRoadmaps(
  tenantSlug: string,
): Promise<PublicRoadmapsResponse> {
  const { stdout } = await execFileAsync(
    API_SCRIPT,
    ["public-read-e2e", tenantSlug],
    { maxBuffer: 10 * 1024 * 1024 },
  )
  return zPublicRoadmapsResponse.parse(JSON.parse(stdout))
}
