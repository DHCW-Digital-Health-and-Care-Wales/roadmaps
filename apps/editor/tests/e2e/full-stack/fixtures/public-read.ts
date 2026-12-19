import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import { resolveServicePort } from "../../../../../../scripts/worktree/dev-ports.ts"

const execFileAsync = promisify(execFile)

const API_DIR = fileURLToPath(new URL("../../../../../api", import.meta.url))
const DB_PORT = resolveServicePort({ variable: "DB_PORT", default: 15432 })

const PUBLIC_READ_SCRIPT = `
import json, sys
from fastapi.testclient import TestClient
from roadmaps_api.app import create_app
from roadmaps_api.settings import load_settings

tenant_slug = sys.argv[1]
with TestClient(create_app(load_settings())) as client:
    response = client.get(f"/api/v1/public/{tenant_slug}/roadmaps")
    if response.status_code != 200:
        sys.stderr.write(f"GET /api/v1/public/{tenant_slug}/roadmaps -> {response.status_code}: {response.text}\\n")
        sys.exit(1)
    sys.stdout.write(json.dumps(response.json()))
`

interface PublicRoadmapItem {
  readonly placement: string
  readonly title: { readonly en: string; readonly cy: string | null }
}

interface PublicRoadmap {
  readonly slug: string
  readonly title: { readonly en: string; readonly cy: string | null }
  readonly statusLabel: {
    readonly en: string
    readonly cy: string | null
  } | null
  readonly publishedAt: string
  readonly items: readonly PublicRoadmapItem[]
}

export interface PublicTenantRoadmaps {
  readonly tenant: {
    readonly slug: string
    readonly name: { readonly en: string; readonly cy: string | null }
  }
  readonly roadmaps: readonly PublicRoadmap[]
}

/**
 * Reads `GET /api/v1/public/{tenantSlug}/roadmaps` through the real FastAPI app running in
 * public mode (`ROADMAPS_SERVE_MODE=public`) connected to the full-stack E2E database as
 * `roadmaps_site_reader_login` (`ADR-018`, `STY-218` S5, D1).
 */
export async function readPublicRoadmaps(
  tenantSlug: string,
): Promise<PublicTenantRoadmaps> {
  const cleanEnv: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith("ROADMAPS_")) cleanEnv[key] = value
  }
  cleanEnv.ROADMAPS_ENV = "local"
  cleanEnv.ROADMAPS_SERVE_MODE = "public"
  cleanEnv.ROADMAPS_DATABASE_URL = `postgresql+psycopg://roadmaps_site_reader_login:roadmaps@127.0.0.1:${String(DB_PORT)}/roadmaps_e2e`
  cleanEnv.ROADMAPS_ALLOWED_HOSTS = "testserver"
  cleanEnv.ROADMAPS_SERVICE_NAME = "roadmaps-api-public-e2e"

  const { stdout } = await execFileAsync(
    "uv",
    [
      "run",
      "--project",
      API_DIR,
      "--locked",
      "python",
      "-c",
      PUBLIC_READ_SCRIPT,
      tenantSlug,
    ],
    { env: cleanEnv, maxBuffer: 10 * 1024 * 1024 },
  )
  return JSON.parse(stdout) as PublicTenantRoadmaps
}
