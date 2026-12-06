import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"
import { parse } from "yaml"

/**
 * The API's local containers publish ports only on 127.0.0.1 (the database also shares
 * Docker's default bridge with other default-bridge containers on this machine, accepted
 * because it holds local fixture data only), pin what they run by digest (the image each
 * pulls, and the base its database is built on in apps/api/db/Dockerfile, which CI's API
 * and full-stack jobs build too), and allocate no per-slot Docker network for the
 * database. The database is in apps/api/compose.yaml; the Jaeger every worktree shares in
 * apps/api/jaeger/compose.yaml.
 */
const ROOT = join(import.meta.dirname, "..")
const DIGEST = /@sha256:[0-9a-f]{64}$/

interface Service {
  image?: string
  build?: unknown
  pull_policy?: string
  ports?: (string | { host_ip?: string })[]
  network_mode?: string
}

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8")
}

function services(path: string): Record<string, Service> {
  return (parse(read(path)) as { services: Record<string, Service> }).services
}

describe.each(["apps/api/compose.yaml", "apps/api/jaeger/compose.yaml"])(
  "%s",
  (path) => {
    it("binds every published port to 127.0.0.1", () => {
      const ports = Object.values(services(path)).flatMap(
        (service) => service.ports ?? [],
      )

      expect(ports).not.toEqual([])
      for (const port of ports) {
        const hostIp =
          typeof port === "string" ? port.split(":")[0] : port.host_ip
        expect(hostIp, `bind ${JSON.stringify(port)} to 127.0.0.1`).toBe(
          "127.0.0.1",
        )
      }
    })

    it("pins by digest each image it pulls rather than builds", () => {
      const all = Object.values(services(path))
      const pulled = all.filter((service) => service.build === undefined)

      expect(all).not.toEqual([])
      for (const { image } of pulled) {
        expect(
          image,
          "Pin the image as name:tag@sha256:<64 hex digits>.",
        ).toMatch(DIGEST)
      }
    })
  },
)

describe("the API's database", () => {
  it("is built from apps/api/db on every up, its image named for the slot", () => {
    const { db } = services("apps/api/compose.yaml")

    // A named image would be one tag every worktree's project shares.
    // Exactly: a dockerfile, args or another context would build past both pins.
    expect(db?.build).toEqual({ context: "./db" })
    expect(db?.pull_policy).toBe("build")
    expect(db?.image).toBeUndefined()
  })

  it("builds on postgres:18 pinned by digest", () => {
    const from = read("apps/api/db/Dockerfile").match(/^FROM .*$/gim)

    expect(from, "One FROM postgres:18@sha256:<64 hex digits>.").toEqual([
      expect.stringMatching(new RegExp(`^FROM postgres:18${DIGEST.source}`)),
    ])
  })

  // Incident: PR #470's full-stack E2E failed on a multi-worktree host when 28
  // per-slot Compose default networks exhausted Docker's predefined address pools
  // (review 2027-03-06).
  it("uses Docker's default bridge network so worktree slots allocate no subnet", () => {
    const { db } = services("apps/api/compose.yaml")

    expect(db?.network_mode).toBe("bridge")
  })
})
