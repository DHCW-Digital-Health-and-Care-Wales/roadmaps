/**
 * Where `pnpm site:sync` reads the roadmaps from: `ROADMAPS_SOURCE` unset or `sheets`
 * reads the Google Sheet, as it always has; `api` reads a tenant's publications from
 * the public read API (STY-158). Anything else, or the API without its origin and
 * tenant, is refused before any read, so a mistyped setting never falls back to the
 * sheet or leaves an older snapshot in place.
 */

// The spreadsheet must be shared as "Anyone with the link can view".
export const DEFAULT_SHEET_ID = "1wuk_pK1LpfLKmdbg6WsY_qKeBC5lcN4rlsjqkAxtflw"

export type SyncSource =
  | { kind: "sheets"; sheetId: string; includeDisabled: boolean }
  | { kind: "api"; tenantSlug: string; url: URL }

const INCLUDE_DISABLED = "--include-disabled"

// A tenant's slug, as the API holds it (2 to 63 characters).
const TENANT_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

// Plain HTTP only to a loopback address written as an IP literal: a local API, never
// a name a resolver could point elsewhere.
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "[::1]"])

/**
 * The API's origin: `https://host[:port]`, or HTTP to IP loopback, with no path,
 * query, fragment, userinfo or default port, exactly as `URL` writes the origin.
 * Errors name the setting, never its value, which could hold a credential.
 */
function readOrigin(value: string): string {
  const refuse = (why: string) =>
    new Error(
      `ROADMAPS_API_ORIGIN ${why}; set it to a bare origin such as https://roadmaps.example`,
    )
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw refuse("is not a URL")
  }
  if (value !== url.origin) {
    throw refuse(
      "is not a bare origin (no path, query, fragment, credentials or default port)",
    )
  }
  if (url.protocol === "https:") return url.origin
  if (url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname)) {
    return url.origin
  }
  throw refuse("must be HTTPS, or HTTP to 127.0.0.1 or [::1]")
}

function readTenantSlug(value: string): string {
  if (value.length < 2 || value.length > 63 || !TENANT_SLUG.test(value)) {
    throw new Error(
      "ROADMAPS_TENANT_SLUG must be 2 to 63 lower-case letters, digits and single hyphens",
    )
  }
  return value
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]
  if (!value) throw new Error(`ROADMAPS_SOURCE=api needs ${name}`)
  return value
}

/** Reads the source from the environment and arguments, or throws before any read. */
export function readSyncSource(
  env: NodeJS.ProcessEnv,
  argv: readonly string[],
): SyncSource {
  const includeDisabled = argv.includes(INCLUDE_DISABLED)
  const source = env.ROADMAPS_SOURCE
  if (source === undefined || source === "sheets") {
    return {
      kind: "sheets",
      sheetId: env.SHEET_ID || DEFAULT_SHEET_ID,
      includeDisabled,
    }
  }
  if (source !== "api") {
    throw new Error('ROADMAPS_SOURCE must be "sheets" (the default) or "api"')
  }
  if (includeDisabled) {
    throw new Error(
      `${INCLUDE_DISABLED} reads the sheet alone; the API serves publications only`,
    )
  }
  const origin = readOrigin(required(env, "ROADMAPS_API_ORIGIN"))
  const tenantSlug = readTenantSlug(required(env, "ROADMAPS_TENANT_SLUG"))
  return {
    kind: "api",
    tenantSlug,
    url: new URL(
      `/api/v1/public/${encodeURIComponent(tenantSlug)}/roadmaps`,
      origin,
    ),
  }
}
