import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { afterEach, beforeEach, expect, it } from "vitest"

import { listRepositoryFiles, ROOT } from "../../build/markdown-helpers.ts"
import { syncPins } from "./sync-pins.ts"

/**
 * Each test bumps one pin in a copy of the repository's own files, as Dependabot does,
 * and looks for what is left behind, so a copy added somewhere the script does not
 * reach fails here before a month's updates do.
 */
const OLD_DIGEST = /@sha256:[\da-f]{64}/
const PLAYWRIGHT_IMAGE = /mcr\.microsoft\.com\/playwright:v\d\S+/
const DIGEST = `sha256:${"a".repeat(64)}`
const SHA256 = "b".repeat(64)
const TERRAFORM =
  /^TERRAFORM_VERSION=(.+)$/m.exec(
    readFileSync(join(ROOT, "scripts/ci/pinned-tools.sh"), "utf8"),
  )?.[1] ?? ""
/** Every file that holds a pin, but for documents and tests. */
const PINNED_FILES = listRepositoryFiles(
  "infra",
  "scripts",
  "apps/api/db/Dockerfile",
  "pnpm-workspace.yaml",
  ".github/workflows/ci.yml",
).filter((path) => {
  if (/\.(?:md|test\.ts)$/.test(path)) return false
  const text = readFileSync(join(ROOT, path), "utf8")
  return (
    OLD_DIGEST.test(text) ||
    text.includes(TERRAFORM) ||
    text.includes("@playwright/test")
  )
})

let root: string

const read = (path: string): string => readFileSync(join(root, path), "utf8")

function bump(path: string, from: string | RegExp, to: string): void {
  const text = read(path)
  expect(text).toMatch(from)
  writeFileSync(join(root, path), text.replace(from, to))
}

const filesHolding = (text: string): string[] =>
  PINNED_FILES.filter((path) => read(path).includes(text))

const sync = (): Promise<string[]> =>
  syncPins(root, {
    playwrightDigest: (tag) =>
      Promise.resolve(tag === "v9.9.9-noble" ? DIGEST : ""),
    terraformSha256: (version) =>
      Promise.resolve(version === "1.99.0" ? SHA256 : ""),
  })

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "sync-pins-"))
  for (const path of PINNED_FILES) {
    mkdirSync(join(root, dirname(path)), { recursive: true })
    copyFileSync(join(ROOT, path), join(root, path))
  }
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

it("changes nothing when every copy is in step", async () => {
  expect(await sync()).toEqual([])
})

it.each([
  ["infra/cloudbuild/step-images.compose.yaml", "google-cloud-cli"],
  ["infra/cloudbuild/step-images.compose.yaml", "cloud-builders/docker"],
  ["apps/api/db/Dockerfile", "postgres"],
])("carries %s's %s image everywhere", async (source, name) => {
  const [before = ""] =
    new RegExp(String.raw`[\w./-]*${name}:[^@\s]+@sha256:\w+`).exec(
      read(source),
    ) ?? []
  const users = filesHolding(before)
  const after = before.replace(OLD_DIGEST, `@${DIGEST}`)
  bump(source, before, after)

  await sync()

  expect(users.length).toBeGreaterThan(1)
  expect(filesHolding(before)).toEqual([])
  expect(filesHolding(after)).toEqual(users)
  expect(await sync()).toEqual([])
})

it("carries Terraform's version to its steps, CI's download and each stack's floor", async () => {
  const users = filesHolding(TERRAFORM)
  bump(
    "infra/cloudbuild/step-images.compose.yaml",
    `hashicorp/terraform:${TERRAFORM}`,
    "hashicorp/terraform:1.99.0",
  )

  await sync()

  expect(filesHolding(TERRAFORM)).toEqual([])
  expect(filesHolding("1.99.0")).toEqual(users)
  expect(read("scripts/ci/pinned-tools.sh")).toContain(
    `TERRAFORM_SHA256=${SHA256}`,
  )
})

it.each([
  ["neither E2E job", 0],
  ["one E2E job of the two", 1],
])(
  "moves both to the catalog's Playwright when %s has its image",
  async (_, moved) => {
    const image = `mcr.microsoft.com/playwright:v9.9.9-noble@${DIGEST}`
    bump(
      "pnpm-workspace.yaml",
      /"@playwright\/test": .+/,
      '"@playwright/test": 9.9.9',
    )
    if (moved) bump(".github/workflows/ci.yml", PLAYWRIGHT_IMAGE, image)

    expect(await sync()).toEqual([".github/workflows/ci.yml"])

    expect(
      read(".github/workflows/ci.yml").match(new RegExp(PLAYWRIGHT_IMAGE, "g")),
    ).toEqual([image, image])
    expect(await sync()).toEqual([])
  },
)

it("writes nothing it could not look up", async () => {
  bump(
    "pnpm-workspace.yaml",
    /"@playwright\/test": .+/,
    '"@playwright/test": 9.9.8',
  )

  await expect(sync()).rejects.toThrow("No digest for Playwright's image")
  expect(read(".github/workflows/ci.yml")).not.toContain("9.9.8")
})
