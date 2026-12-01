import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"
import { parse } from "yaml"

/**
 * The API's local containers are reachable only from this machine, and their images are
 * pinned by digest: its database (apps/api/compose.yaml, built from apps/api/db), which
 * CI's API and full-stack jobs start too, and the Jaeger every worktree shares
 * (apps/api/jaeger/compose.yaml).
 */
const ROOT = join(import.meta.dirname, "..")
const DIGEST = /@sha256:[0-9a-f]{64}$/

interface Service {
  image?: string
  build?: { context?: string }
  pull_policy?: string
  ports?: (string | { host_ip?: string })[]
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
  },
)

describe("apps/api/jaeger/compose.yaml", () => {
  it("pins each image by digest", () => {
    const images = Object.values(services("apps/api/jaeger/compose.yaml")).map(
      (service) => service.image,
    )

    expect(images).not.toEqual([])
    for (const image of images) {
      expect(
        image,
        "Pin the image as name:tag@sha256:<64 hex digits>.",
      ).toMatch(DIGEST)
    }
  })
})

describe("the API's database", () => {
  it("is built from apps/api/db on every up, its image named for the slot", () => {
    const { db } = services("apps/api/compose.yaml")

    // A named image would be one tag every worktree's project shares.
    expect(db).toMatchObject({
      build: { context: "./db" },
      pull_policy: "build",
    })
    expect(db?.image).toBeUndefined()
  })

  it("builds on postgres:18 pinned by digest", () => {
    const from = read("apps/api/db/Dockerfile").match(/^FROM .*$/gm)

    expect(from, "One FROM postgres:18@sha256:<64 hex digits>.").toEqual([
      expect.stringMatching(new RegExp(`^FROM postgres:18${DIGEST.source}`)),
    ])
  })

  it("installs plpgsql_check at an exact version, holding PostgreSQL at the image's", () => {
    const dockerfile = read("apps/api/db/Dockerfile")
    const hold = dockerfile.indexOf('apt-mark hold "postgresql-$PG_MAJOR"')
    const install = dockerfile.indexOf(
      '"postgresql-$PG_MAJOR-plpgsql-check=$PLPGSQL_CHECK_VERSION"',
    )

    expect(dockerfile).toMatch(/^ARG PLPGSQL_CHECK_VERSION=\S+$/m)
    expect(hold, "Hold PostgreSQL before apt installs anything.").not.toBe(-1)
    expect(install, "Install the pinned version.").toBeGreaterThan(hold)
  })
})
