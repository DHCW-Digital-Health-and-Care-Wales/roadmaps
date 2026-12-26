import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { listRepositoryFiles, ROOT } from "./markdown-helpers.ts"

/**
 * This repository is public, so what infra/, the hosting runbook and the delivery run
 * summaries commit must give an attacker nothing: no project number or Google account ID,
 * email address, run.app host, organisation, folder or billing ID, Workspace customer ID,
 * OAuth client secret or private key (EPC-023, Public-repository infrastructure hygiene;
 * STY-119 D13), nor a rate limit (STY-257 S3): a fixture's is one digit, an interval
 * Google never takes. Each line of public-identifier-patterns.txt is one such shape,
 * matched case-insensitively, as the runbook's search of a commit message and a pull
 * request's body matches it too (docs/operations/google-cloud-hosting.md). Project
 * IDs and custom domains have no fixed shape, so a reviewer flags any not plainly public.
 */
const PATTERNS = readFileSync(
  join(ROOT, "build/public-identifier-patterns.txt"),
  "utf8",
)
  .split("\n")
  .filter((line) => line !== "")
  .map((line) => new RegExp(line, "gi"))

/**
 * Matches that are placeholders, not identifiers: Terraform's and Python's
 * interpolations, fixtures in reserved or invented projects, and the fixture people the
 * tests grant IAP, at the domain IAP admits. A real identifier matches none.
 */
const PLACEHOLDERS = [
  // Reserved example domains, and commit trailers' no-reply addresses.
  /@([a-z0-9-]+\.)*example(\.(com|org|net))?$/i,
  /^noreply@/i,
  // Service accounts and agents of the test fixtures' invented projects.
  /@(p|example-project)\.iam\.gserviceaccount\.com$/i,
  /^service-(0|123|999)@(gcp-sa-[a-z-]+|serverless-robot-prod)\.iam\.gserviceaccount\.com$/i,
  /^123@cloudservices\.gserviceaccount\.com$/i,
  // The test fixtures' people.
  /^(developer|developers|operator|operators|outsider|anyone)@wales\.nhs\.uk$/i,
  // A database URL's login on the loopback sidecar.
  /@127\.0\.0\.1$/,
  // The runbook's placeholder: $PROJECT_NUMBER-compute@..., service-$PROJECT_NUMBER@...
  /^PROJECT_NUMBER(-compute)?@/,
  // run.app hosts built by Terraform or Python from variables, or a fixture's number.
  /^(roadmaps(-public)?-123\.europe-west2)?\.run\.app$/i,
]

/** Each match in `text` that is not a placeholder, with its line number. */
function findIdentifiers(text: string): string[] {
  const found: string[] = []
  text.split("\n").forEach((line, index) => {
    for (const pattern of PATTERNS) {
      for (const match of line.matchAll(pattern)) {
        if (!PLACEHOLDERS.some((placeholder) => placeholder.test(match[0]))) {
          found.push(`${String(index + 1)}: ${match[0]}`)
        }
      }
    }
  })
  return found
}

const SCANNED = listRepositoryFiles(
  "infra",
  "docs/operations/google-cloud-hosting.md",
  "docs/analysis/delivery-runs",
)

describe("the public repository's infrastructure files and run summaries", () => {
  it("scans infra/, the hosting runbook and the run summaries", () => {
    expect(SCANNED).toContain("docs/operations/google-cloud-hosting.md")
    expect(SCANNED).toContain("infra/envs/dev/service.tf")
    expect(SCANNED).toContain("docs/analysis/delivery-runs/_template.md")
  })

  it.each(SCANNED)("%s holds no internal identifier", (path) => {
    expect(
      findIdentifiers(readFileSync(join(ROOT, path), "utf8")),
      `Move each of these from ${path} to the private store, or write it as a placeholder (docs/operations/google-cloud-hosting.md, What stays out of this runbook). If a match is harmless, such as a package version, a CI run link or a long count, reword it rather than loosening the check.`,
    ).toEqual([])
  })
})

describe("the identifier check", () => {
  it.each([
    ["a project number", "project_number = 123456789012"],
    ["a Google account ID", "GCP_IAP_UID=109876543210987654321"],
    ["a person's email", 'iap_members = ["user:jane.doe@wales.nhs.uk"]'],
    ["a personal email elsewhere", "contact someone.else@gmail.com"],
    [
      "a service account in a real project",
      "dev-runtime@acme-widgets-dev.iam.gserviceaccount.com",
    ],
    [
      "a real project's service agent",
      "service-123456789012@gcp-sa-iap.iam.gserviceaccount.com",
    ],
    ["a run.app host", "https://roadmaps-abc123xyz-nw.a.run.app"],
    ["an organisation ID", "organizations/123456789012"],
    ["a folder ID", "folders/987654321098"],
    ["a billing account", "billingAccounts/01A2B3-C4D5E6-F7A8B9"],
    ["a bare billing account", "billing: 01a2b3-c4d5e6-f7a8b9"],
    ["a Workspace customer ID", "customer C01abc2de"],
    ["an OAuth client secret", "GOCSPX-AbCdEfGhIjKlMnOp"],
    ["a private key", "-----BEGIN PRIVATE KEY-----"],
    ["a service account key file", '{"private_key_id": "abc"}'],
    ["a rate limit's interval", "interval_sec = 11"],
    ["a rate limit's count on a line of its own", "  count        = 11"],
    ["a rate limit in a private file", '"sign_in": {"count": "11"}'],
    ["a rate limit as Google's API writes it", '"intervalSec": 11'],
    ["a rate limit in a command", '--rate-limit-threshold-count "11"'],
    ["a ban's length in a command", "--ban-duration-sec=11"],
  ])("catches %s", (_, text) => {
    expect(findIdentifiers(text)).not.toEqual([])
  })

  it.each([
    [
      "an interpolated service account",
      '"${name}@${var.project_id}.iam.gserviceaccount.com"',
    ],
    [
      "an interpolated run.app host",
      '"${name}-${var.project_number}.${var.region}.run.app"',
    ],
    [
      "a fixture's service account",
      "dev-app-deployer@example-project.iam.gserviceaccount.com",
    ],
    [
      "a fixture's public read host",
      "https://roadmaps-public-123.europe-west2.run.app",
    ],
    ["a fixture's person", "user:developer@wales.nhs.uk"],
    ["an example address", "alerts@example.com"],
    [
      "a sha256 digest",
      "postgres:18@sha256:f5cbc081c25690710f3fc6f4c61a7565382bae01ca0d0f2028a53d7926b85a20",
    ],
    ["a fixture's rate limit", "sign_in = { count = 1, interval_sec = 5 }"],
    ["a commit trailer", "Co-Authored-By: Claude <noreply@anthropic.com>"],
  ])("lets %s pass", (_, text) => {
    expect(findIdentifiers(text)).toEqual([])
  })
})
