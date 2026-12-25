/**
 * `pnpm repo:sync-pins`: carries a version or image Dependabot bumped to every other
 * place that holds it, since it bumps one file and the tests in build/ hold the copies
 * together. Run it on Dependabot's branch (docs/operations/dependency-updates.md). Each
 * pin has one source, the file Dependabot edits; running it again changes nothing.
 */
import { globSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const DATABASE_DOCKERFILE = "apps/api/db/Dockerfile"
const STEP_IMAGES = "infra/cloudbuild/step-images.compose.yaml"
const PINNED_TOOLS = "scripts/ci/pinned-tools.sh"
const WORKSPACE = "pnpm-workspace.yaml"
const CI_WORKFLOW = ".github/workflows/ci.yml"

/** `<name>:<tag>@sha256:<digest>`, wherever it stands. */
const IMAGE =
  /(?<![\w./-])(?<name>[a-z\d][\w./-]*):(?<tag>[\w.-]+)@sha256:[\da-f]{64}/g

/** The E2E jobs' image, in ci.yml. */
const PLAYWRIGHT_IMAGE =
  /mcr\.microsoft\.com\/playwright:[\w.-]+@sha256:[\da-f]{64}/g

/** What the registries say, asked only when a copy's version is not its source's. */
export interface Registry {
  playwrightDigest: (tag: string) => Promise<string>
  terraformSha256: (version: string) => Promise<string>
}

async function fetchOk(url: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, init)
  if (!response.ok) throw new Error(`${url}: ${String(response.status)}`)
  return response
}

const registry: Registry = {
  /** The digest of the image's index, which covers every platform, as `docker pull` prints it. */
  async playwrightDigest(tag) {
    const url = `https://mcr.microsoft.com/v2/playwright/manifests/${tag}`
    const { headers } = await fetchOk(url, {
      method: "HEAD",
      headers: { Accept: "application/vnd.oci.image.index.v1+json" },
    })
    return headers.get("docker-content-digest") ?? ""
  },
  async terraformSha256(version) {
    const release = `terraform_${version}`
    const sums = await fetchOk(
      `https://releases.hashicorp.com/terraform/${version}/${release}_SHA256SUMS`,
    )
    return (
      (await sums.text())
        .split("\n")
        .find((line) => line.endsWith(` ${release}_linux_amd64.zip`))
        ?.split(" ")[0] ?? ""
    )
  },
}

/** Brings every copy under `root` to its source, and returns the files it changed. */
export async function syncPins(
  root: string,
  { playwrightDigest, terraformSha256 }: Registry = registry,
): Promise<string[]> {
  const changed = new Set<string>()
  const read = (path: string): string => readFileSync(join(root, path), "utf8")
  const files = (...patterns: string[]): string[] =>
    globSync(patterns, { cwd: root })

  /** The one group `pattern` captures in `path`, which must be there. */
  function find(path: string, pattern: RegExp): string {
    const found = pattern.exec(read(path))?.[1]
    if (!found) throw new Error(`${path} holds no ${String(pattern)}`)
    return found
  }

  function rewrite(path: string, edit: (text: string) => string): void {
    const before = read(path)
    const after = edit(before)
    if (after === before) return
    writeFileSync(join(root, path), after)
    changed.add(path)
  }

  /** Points each `targets` reference to an image `source` names at `source`'s own. */
  function syncImages(source: string, targets: string[]): void {
    const pinned = new Map(
      [...read(source).matchAll(IMAGE)].map((match) => [
        match.groups?.name,
        match[0],
      ]),
    )
    for (const target of targets) {
      rewrite(target, (text) =>
        text.replace(
          IMAGE,
          (reference, name: string) => pinned.get(name) ?? reference,
        ),
      )
    }
  }

  // PostgreSQL first: the step images list it too, for dev's containers.
  syncImages(DATABASE_DOCKERFILE, [STEP_IMAGES])
  syncImages(
    STEP_IMAGES,
    files(
      "infra/cloudbuild/*.yaml",
      "infra/bootstrap/policy-check/*.yaml",
      "infra/envs/*/containers/*.json",
    ),
  )

  const terraform = find(STEP_IMAGES, /hashicorp\/terraform:([\d.]+)@/)
  if (find(PINNED_TOOLS, /^TERRAFORM_VERSION=(.+)$/m) !== terraform) {
    const sha256 = await terraformSha256(terraform)
    if (!/^[\da-f]{64}$/.test(sha256))
      throw new Error(`No checksum for Terraform ${terraform}`)
    rewrite(PINNED_TOOLS, (text) =>
      text
        .replace(/^TERRAFORM_VERSION=.+$/m, `TERRAFORM_VERSION=${terraform}`)
        .replace(/^TERRAFORM_SHA256=.+$/m, `TERRAFORM_SHA256=${sha256}`),
    )
  }
  for (const path of files("infra/**/versions.tf")) {
    rewrite(path, (text) =>
      text.replace(/(required_version = ">= )[\d.]+/, `$1${terraform}`),
    )
  }

  const playwright = find(WORKSPACE, /^ {2}"@playwright\/test": ([\d.]+)$/m)
  const tag = `v${playwright}-noble`
  const jobImages = new Set(read(CI_WORKFLOW).match(PLAYWRIGHT_IMAGE))
  const [jobImage = ""] = jobImages
  if (jobImages.size !== 1 || !jobImage.includes(`:${tag}@`)) {
    const digest = await playwrightDigest(tag)
    if (!/^sha256:[\da-f]{64}$/.test(digest))
      throw new Error(`No digest for Playwright's image ${tag}`)
    rewrite(CI_WORKFLOW, (text) =>
      text.replace(
        PLAYWRIGHT_IMAGE,
        `mcr.microsoft.com/playwright:${tag}@${digest}`,
      ),
    )
  }
  return [...changed]
}

if (import.meta.main) {
  const changed = await syncPins(join(import.meta.dirname, "../.."))
  console.log(changed.map((path) => `synced ${path}`).join("\n") || "in step")
}
