import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"
import { parse } from "yaml"

import { ROOT } from "./markdown-helpers.ts"

/**
 * A version or image digest written in two files moves in both together. Dependabot
 * bumps each Dockerfile's directory in its own pull request (.github/dependabot.yml)
 * and leaves alone a RUN line's pnpm, .nvmrc, dev's containers/*.json and ci.yml's container
 * image, so a bump that left its twin behind would build, test and ship two versions
 * of one tool. Each test fails naming both files and both values.
 */
const DOCKERFILE = "Dockerfile"
const DEV_TOOLS_DOCKERFILE = "apps/api/dev-tools.Dockerfile"
const DATABASE_DOCKERFILE = "apps/api/db/Dockerfile"
// Each `dev` service's containers, one file per service (STY-159).
const DEV_CONTAINERS = readdirSync(join(ROOT, "infra/envs/dev/containers"))
  .filter((file) => file.endsWith(".json"))
  .map((file) => `infra/envs/dev/containers/${file}`)
const PIPELINE = "infra/cloudbuild/pipeline.json"
const CI_WORKFLOW = ".github/workflows/ci.yml"
const WORKSPACE = "pnpm-workspace.yaml"

/** `FROM [--platform=…] <image> [AS <stage>]`, the image a stage builds on. */
const FROM = /^FROM[ \t]+(?:--\S+[ \t]+)*(\S+)/gim
/** A versioned tag pinned by its digest. */
const PINNED = /^[^@\s]+:[^@:\s]+@sha256:[0-9a-f]{64}$/

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8")
}

/** The image name of a reference, without its tag or digest. */
function imageName(reference: string): string {
  return reference.replace(/@.*$/, "").replace(/:[^/]*$/, "")
}

/** The images a Dockerfile's stages build on, named `name`, each once. */
function baseImages(path: string, name: string): string[] {
  return [
    ...new Set(
      [...read(path).matchAll(FROM)]
        .map(([, image = ""]) => image)
        .filter((image) => imageName(image) === name),
    ),
  ]
}

/** The one image named `name` that a Dockerfile builds on, pinned by tag and digest. */
function theBaseImage(path: string, name: string): string {
  const images = baseImages(path, name)
  expect(images, `${path} builds on one ${name} image`).toHaveLength(1)
  const [image = ""] = images
  expect(image, `${path} pins ${name} by tag and digest`).toMatch(PINNED)
  return image
}

describe("the production image's Node toolchain", () => {
  it("installs the pnpm that package.json's packageManager names", () => {
    const packageManager = (
      JSON.parse(read("package.json")) as { packageManager: string }
    ).packageManager.replace(/\+.*$/, "")
    const installed = [...read(DOCKERFILE).matchAll(/\bpnpm@(\S+)/g)].map(
      ([reference]) => reference,
    )

    expect(installed, `${DOCKERFILE} installs pnpm once, by version`).toEqual([
      expect.stringMatching(/^pnpm@\d+\.\d+\.\d+$/),
    ])
    expect(
      installed[0],
      `${DOCKERFILE} installs ${String(installed[0])}, package.json's packageManager is ${packageManager}: move both together.`,
    ).toBe(packageManager)
  })

  it("builds on the Node major .nvmrc names", () => {
    const major = /^v?(\d+)/.exec(read(".nvmrc").trim())?.[1]
    const node = theBaseImage(DOCKERFILE, "node")

    expect(major, ".nvmrc names a Node version").toBeDefined()
    expect(
      /^node:(\d+)/.exec(node)?.[1],
      `${DOCKERFILE} builds on ${node}, .nvmrc names Node ${String(major)}: move both together.`,
    ).toBe(major)
  })
})

describe("the production and dev-tools images' Python toolchain", () => {
  it.each(["ghcr.io/astral-sh/uv", "python"])(
    "builds on one %s image, tag and digest, in both",
    (name) => {
      const production = theBaseImage(DOCKERFILE, name)
      const devTools = theBaseImage(DEV_TOOLS_DOCKERFILE, name)

      expect(
        devTools,
        `${DEV_TOOLS_DOCKERFILE} builds on ${devTools}, ${DOCKERFILE} on ${production}: move both together.`,
      ).toBe(production)
    },
  )
})

function devContainers(path: string): {
  postgres: string
  placeholder: string
} {
  return JSON.parse(read(path)) as { postgres: string; placeholder: string }
}

describe("the API's database image", () => {
  it("reads the containers of each dev service pipeline.json names, and no other", () => {
    const { services } = JSON.parse(read(PIPELINE)) as {
      services: Record<string, string>
    }

    expect(DEV_CONTAINERS.toSorted()).toEqual(
      Object.values(services)
        .map((name) => `infra/envs/dev/containers/${name}.json`)
        .toSorted(),
    )
  })

  it.each(DEV_CONTAINERS)(
    "is the PostgreSQL dev runs in %s, by tag and digest",
    (path) => {
      const built = theBaseImage(DATABASE_DOCKERFILE, "postgres")
      const dev = devContainers(path).postgres

      expect(
        dev,
        `${path} runs ${dev}, ${DATABASE_DOCKERFILE} builds on ${built}: move both together.`,
      ).toBe(built)
    },
  )
})

describe("dev's placeholder", () => {
  it("is one image, by digest, in every dev service", () => {
    const pinned = DEV_CONTAINERS.map((path) => ({
      path,
      placeholder: devContainers(path).placeholder,
    }))

    expect(
      new Set(pinned.map(({ placeholder }) => placeholder)).size,
      `Each dev service starts on its own placeholder: move them together. ${JSON.stringify(pinned)}`,
    ).toBe(1)
  })
})

describe("ci.yml's Playwright image", () => {
  it("is of the @playwright/test version the catalog pins", () => {
    const catalogued = (
      parse(read(WORKSPACE)) as { catalog: Record<string, string> }
    ).catalog["@playwright/test"]
    const images = [
      ...read(CI_WORKFLOW).matchAll(
        /^\s*image:\s*(mcr\.microsoft\.com\/playwright:\S+)/gm,
      ),
    ].map(([, image = ""]) => image)

    expect(catalogued, `${WORKSPACE} pins @playwright/test exactly`).toMatch(
      /^\d+\.\d+\.\d+$/,
    )
    expect(images, `${CI_WORKFLOW} runs a Playwright image`).not.toEqual([])
    for (const image of images) {
      expect(image).toMatch(PINNED)
      expect(
        /:v([^-@]+)/.exec(image)?.[1],
        `${CI_WORKFLOW} runs ${image}, ${WORKSPACE} pins @playwright/test ${String(catalogued)}: move both together.`,
      ).toBe(catalogued)
    }
  })
})

describe("the worktree script's teardown of a slot's containers", () => {
  it("removes each container apps/api/scripts/api.sh runs outside Compose", () => {
    const run = [
      ...read("apps/api/scripts/api.sh").matchAll(
        /"\$DB_PROJECT-([a-z0-9-]+)"/g,
      ),
    ].map((match) => match[1])
    const removed = [
      ...read("scripts/worktree/worktree.sh").matchAll(/"\$1-([a-z0-9-]+)"/g),
    ].map((match) => match[1])

    expect(
      removed.toSorted(),
      "worktree.sh's remove_database must remove what api.sh names",
    ).toEqual(run.toSorted())
    expect(run.length).toBeGreaterThan(0)
  })
})
