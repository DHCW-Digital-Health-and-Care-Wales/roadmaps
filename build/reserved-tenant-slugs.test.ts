import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { ROOT } from "./markdown-helpers.ts"

const MODELS = "apps/api/src/roadmaps_api/models.py"
const ROUTES = "apps/editor/src/routes"

/**
 * A tenant's workspace is `/#/<slug>/…`, so a tenant whose slug is an editor page's first
 * path segment could not be opened. The API holds the slugs no tenant takes, which a new
 * root route joins with a revision that replaces the database's constraint (STY-104 D5).
 */
describe("the tenant slugs the API reserves", () => {
  it("hold the first path segment of every root route in the editor", () => {
    const list = /^RESERVED_TENANT_SLUGS: Final = \(([^)]*)\)/m.exec(
      readFileSync(join(ROOT, MODELS), "utf8"),
    )
    const reserved = [...(list?.[1] ?? "").matchAll(/"([^"]+)"/g)].map(
      ([, slug]) => slug,
    )
    const segments = readdirSync(join(ROOT, ROUTES))
      .map((file) => file.replace(/\.tsx$/, "").split(".")[0] ?? "")
      .filter(
        (segment) => !["", "__root", "index", "$tenantSlug"].includes(segment),
      )

    expect(segments).toContain("sign-in")
    expect(
      segments.filter((segment) => !reserved.includes(segment)),
      `${ROUTES} segments missing from RESERVED_TENANT_SLUGS in ${MODELS}`,
    ).toEqual([])
  })
})
