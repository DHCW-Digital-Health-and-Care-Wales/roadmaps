import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"
import { parse } from "yaml"

import { listRepositoryFiles, ROOT } from "./markdown-helpers.ts"

/**
 * Every image the Cloud Build pipeline runs is pinned by versioned tag and digest in
 * infra/cloudbuild/step-images.compose.yaml, which Dependabot's docker-compose ecosystem
 * refreshes, a week after each release (STY-119 D31). Nothing runs that file, so a bump
 * there changes nothing until the same image changes where it is used: each image used
 * must appear in it verbatim, and each one listed must be used, so a Dependabot pull
 * request fails here until `pnpm repo:sync-pins` moves both together. Terraform's
 * version is held to one value across infra-apply's image, CI's download and each
 * stack's floor, and the Google ruleset's across CI's download and TFLint's
 * configuration.
 */
interface Step {
  name: string
}
interface BuildConfig {
  steps: Step[]
}

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8")
}

const COMPOSE = "infra/cloudbuild/step-images.compose.yaml"
const listed = Object.values(
  (parse(read(COMPOSE)) as { services: Record<string, { image: string }> })
    .services,
).map((service) => service.image)

const CONFIGS = [
  ...readdirSync(join(ROOT, "infra/cloudbuild"))
    .filter(
      (file) => file.endsWith(".yaml") && file !== "step-images.compose.yaml",
    )
    .map((file) => `infra/cloudbuild/${file}`),
  // policy-check's inline config, loaded by an operator's bootstrap apply (STY-119 D32).
  "infra/bootstrap/policy-check/cloudbuild.yaml",
]
const stepImages = CONFIGS.flatMap((path) =>
  (parse(read(path)) as BuildConfig).steps.map((step) => ({
    path,
    image: step.name,
  })),
)
// Each `dev` service's PostgreSQL. The placeholder stays out: deploy-dev knows a
// never-deployed service by its exact digest.
const devContainers = readdirSync(join(ROOT, "infra/envs/dev/containers"))
  .filter((file) => file.endsWith(".json"))
  .map((file) => `infra/envs/dev/containers/${file}`)
const used = [
  ...stepImages,
  ...devContainers.map((path) => ({
    path,
    image: (JSON.parse(read(path)) as { postgres: string }).postgres,
  })),
]

const pinned = (name: string, path: string): string => {
  const match = new RegExp(`^${name}=(.+)$`, "m").exec(read(path))
  if (!match?.[1]) throw new Error(`${name} is not set in ${path}`)
  return match[1]
}

describe("the Cloud Build pipeline's images", () => {
  it("reads every build config", () => {
    expect(CONFIGS).toEqual(
      expect.arrayContaining([
        "infra/cloudbuild/infra-apply.yaml",
        "infra/cloudbuild/build-prod.yaml",
        "infra/cloudbuild/build-dev-tools.yaml",
        "infra/cloudbuild/deploy-dev.yaml",
        "infra/bootstrap/policy-check/cloudbuild.yaml",
      ]),
    )
  })

  it.each(used)(
    "$path's $image is listed verbatim in the compose file",
    ({ image }) => {
      expect(
        listed,
        `Run pnpm repo:sync-pins to use the one ${COMPOSE} lists, or add ${image} to it.`,
      ).toContain(image)
    },
  )

  it.each(listed)("%s is used", (image) => {
    expect(
      used.map((use) => use.image),
      `${image} in ${COMPOSE} is used nowhere: run pnpm repo:sync-pins to change it where it is used, or remove it.`,
    ).toContain(image)
  })

  it.each(listed)("%s is pinned by a versioned tag and its digest", (image) => {
    expect(image).toMatch(/:[0-9][^:@]*@sha256:[0-9a-f]{64}$/)
  })
})

describe("the infrastructure tools' versions", () => {
  const terraform = pinned("TERRAFORM_VERSION", "scripts/ci/pinned-tools.sh")

  /** Every stack and module: each directory with a versions.tf, as infra/ci/verify.sh finds them. */
  const terraformDirs = listRepositoryFiles("infra")
    .filter((path) => path.endsWith("/versions.tf"))
    .map((path) => path.slice(0, -"/versions.tf".length))

  it("runs one Terraform in infra-apply and CI, and each stack requires at least it", () => {
    expect(
      listed.filter((image) => image.startsWith("hashicorp/terraform:")),
    ).toEqual([
      expect.stringMatching(
        new RegExp(`^hashicorp/terraform:${terraform.replaceAll(".", "\\.")}@`),
      ),
    ])
    // Every directory with Terraform in it, so a stack whose versions.tf is renamed is
    // not dropped from CI's checks unnoticed.
    const withTerraform = new Set(
      listRepositoryFiles("infra")
        .filter((path) => path.endsWith(".tf"))
        .map((path) => path.slice(0, path.lastIndexOf("/"))),
    )
    expect(new Set(terraformDirs)).toEqual(withTerraform)
    for (const dir of terraformDirs) {
      expect(read(`${dir}/versions.tf`), dir).toContain(
        `required_version = ">= ${terraform}, < 2.0.0"`,
      )
    }
  })

  it("has Dependabot refresh every stack's and module's providers", () => {
    const dependabot = parse(read(".github/dependabot.yml")) as {
      updates: { "package-ecosystem": string; directories?: string[] }[]
    }
    const terraformUpdate = dependabot.updates.find(
      (update) => update["package-ecosystem"] === "terraform",
    )
    // Dependabot expands this with Ruby's Dir.glob: every directory below infra/, at any
    // depth, but not infra/ itself.
    expect(terraformUpdate?.directories).toEqual(["/infra/**/*"])
    expect(terraformDirs).not.toEqual([])
    expect(terraformDirs).not.toContain("infra")
  })

  it("lints with the Google ruleset CI installs", () => {
    expect(read("infra/.tflint.hcl")).toContain(
      `version = "${pinned("TFLINT_GOOGLE_VERSION", "scripts/ci/pinned-tools.sh")}"`,
    )
  })
})
