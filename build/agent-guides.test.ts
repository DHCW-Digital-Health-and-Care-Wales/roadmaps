import { readFileSync } from "node:fs"
import { basename, dirname, extname, join, posix } from "node:path"

import { describe, expect, it } from "vitest"
import { parse as parseYaml } from "yaml"

import {
  checkoutMembership,
  listRepositoryFiles,
  ROOT,
  SKIPPED_PROSE,
} from "./markdown-helpers.ts"

/**
 * The root guide loads into every agent session, so its size is a budget and it holds
 * rules, never a record of deliveries (docs/operations/authoring-agent-instructions.md).
 * Incident: by November 2026 the root guide had grown to about 9,900 words, 87% of them
 * a per-delivery handoff log. Review the budget's headroom by February 2027.
 */
const ROOT_GUIDE_WORD_BUDGET = 1200

/**
 * A slim guide is one prompt to an expert, so its size is a budget too. The coordination
 * guides get a larger one: they govern workers and threads that start, stall and stop out
 * of the agent's sight, where a missing rule loses work and no code or check reveals it.
 */
const SLIM_GUIDE_CHARACTER_BUDGET = 1300
const COORDINATION_GUIDE_CHARACTER_BUDGET = 2000
const COORDINATION_GUIDES = new Set([
  ".agents/skills/orchestrate-slim/SKILL.md",
  "docs/operations/delegation-slim.md",
])

/**
 * Every guide file the policy names (docs/operations/authoring-agent-instructions.md):
 * an `AGENTS.md` or `CLAUDE.md` anywhere, each file under these directories, and these
 * standalone files.
 */
const GUIDE_DIRECTORIES = [
  ".agents/skills/",
  ".agents/roles/",
  ".claude/agents/",
]
const GUIDE_FILES = new Set([
  "apps/typescript-react-conventions.md",
  ".agents/lanes.md",
])
const GUIDE_NAMES = new Set(["AGENTS.md", "CLAUDE.md"])
const BINARY_EXTENSIONS = new Set([".png"])
/** `docs/` defines the record and idea ID formats, so its own guide is exempt, and no other. */
const RECORDS_GUIDE = "docs/AGENTS.md"

/**
 * A backlog record or idea ID a guide shows once as an example of the format, not as a
 * citation: the guide, then the IDs it may show. A test below fails when the example
 * goes, so the list cannot outlive it.
 */
const FORMAT_EXAMPLES: Readonly<Record<string, readonly string[]>> = {
  ".agents/skills/implement-story/references/pull-requests.md": ["STY-010"],
}

/**
 * Matches backlog record IDs (`STY`, `DEF`, `CHO`, `EPC`) and idea IDs (`IDA`).
 * Not preceded by a letter or digit, nor followed by a digit, since `\b` treats `_` as
 * part of a word and so missed an ID set in italics (`_STY-… amendments_`, an ADR
 * section's name), which a reviewer caught instead. Review by February 2027.
 */
const RECORD_OR_IDEA_ID = /(?<![A-Za-z\d])(?:STY|DEF|CHO|EPC|IDA)-\d{3}(?!\d)/g

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8")
}

function selectGuides(paths: readonly string[]): string[] {
  return paths.filter(
    (path) =>
      path !== RECORDS_GUIDE &&
      !BINARY_EXTENSIONS.has(extname(path)) &&
      (GUIDE_NAMES.has(basename(path)) ||
        GUIDE_FILES.has(path) ||
        GUIDE_DIRECTORIES.some((directory) => path.startsWith(directory))),
  )
}

/** Each example is exempt once: a second citation of its ID in the file still fails. */
function citedRecordOrIdeaIds(path: string): string[] {
  const cited: string[] = [...(read(path).match(RECORD_OR_IDEA_ID) ?? [])]
  for (const example of FORMAT_EXAMPLES[path] ?? []) {
    const index = cited.indexOf(example)
    if (index !== -1) cited.splice(index, 1)
  }
  return cited
}

/**
 * Repo-root backticked paths in every Markdown guide file, `docs/AGENTS.md` among them
 * (a skill's scripts and assets are code, whose strings are not citations), name a
 * file or directory in the checkout: tracked or untracked but not ignored, so a path
 * that exists only as a local artifact fails here as it would in CI.
 * `markdown-links.test.ts` checks only Markdown links, which agent guides avoid in
 * favour of plain code spans.
 * Incident: in November 2026 a review found broken/relative `fixtures/…` paths in
 * `apps/editor/tests/e2e/AGENTS.md` that looked like repo-root paths, and a skill
 * reference cited its script by a path relative to the skill. Review by 2027-02-24.
 */
const REPO_ROOT_PREFIX =
  /^(?:apps|packages|docs|build|scripts|fixtures|infra|\.agents|\.claude|\.github)\//
const PLACEHOLDER = /[<>*…{}$]/
const GITIGNORED_PATH =
  /(?:^|\/)(?:\.env[^/]*\.local|\.data|node_modules|\.artifacts)(?:\/|$)/
const INLINE_CODE =
  /(?<!`)(?<ticks>`+)(?!`)(?<content>(?:(?!\n[ \t]*\n)[\s\S])*?)(?<!`)\k<ticks>(?!`)/g

function repoRootPathsIn(markdown: string): string[] {
  const prose = markdown.replace(SKIPPED_PROSE, "")
  const paths = new Set<string>()
  for (const match of prose.matchAll(INLINE_CODE)) {
    const raw = match.groups?.content ?? ""
    if (raw.includes("\n")) continue
    const trimmed = raw.trim()
    if (
      trimmed.includes(" ") ||
      !REPO_ROOT_PREFIX.test(trimmed) ||
      PLACEHOLDER.test(trimmed) ||
      GITIGNORED_PATH.test(trimmed)
    ) {
      continue
    }
    paths.add(trimmed)
  }
  return [...paths]
}

/**
 * Every `AGENTS.md` has a sibling `CLAUDE.md` that only imports it (`@AGENTS.md`), and
 * no orphan `CLAUDE.md` sits without an `AGENTS.md`
 * (docs/operations/authoring-agent-instructions.md).
 * Guards against retiring or adding a nested guide without updating its shim.
 * Review by 2027-02-24.
 */
function claudeShimMismatches(
  paths: readonly string[],
  readContent: (path: string) => string,
): string[] {
  const agents = new Set(paths.filter((path) => basename(path) === "AGENTS.md"))
  const claudes = new Set(
    paths.filter((path) => basename(path) === "CLAUDE.md"),
  )
  const sibling = (path: string, name: string) => {
    const dir = dirname(path)
    return dir === "." ? name : `${dir}/${name}`
  }

  const mismatches: string[] = []
  for (const path of agents) {
    const shim = sibling(path, "CLAUDE.md")
    if (!claudes.has(shim)) {
      mismatches.push(`missing ${shim} for ${path}`)
    } else if (readContent(shim).trim() !== "@AGENTS.md") {
      mismatches.push(`${shim} must contain only "@AGENTS.md"`)
    }
  }
  for (const path of claudes) {
    const guide = sibling(path, "AGENTS.md")
    if (!agents.has(guide)) {
      mismatches.push(`orphan ${path} without ${guide}`)
    }
  }
  return mismatches
}

/**
 * A `SKILL.md` with `disable-model-invocation: true` has a sibling `agents/openai.y*ml`
 * with `allow_implicit_invocation: false`, and a skill whose `openai.y*ml` sets that has
 * `disable-model-invocation: true`, so Claude and Codex runtimes agree on discovery.
 * Incident: in November 2026 adding `disable-model-invocation: true` to SKILL.md left
 * sibling `agents/openai.yaml` files with `allow_implicit_invocation: true`.
 * Review by 2027-02-24.
 */
function invocationPolicyMismatches(
  paths: readonly string[],
  readContent: (path: string) => string,
): string[] {
  const pathSet = new Set(paths)
  const skillManifests = paths.filter((path) =>
    /^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(path),
  )
  const mismatches: string[] = []
  for (const skillPath of skillManifests) {
    const frontmatter = /^---\n([\s\S]*?)\n---/.exec(
      readContent(skillPath),
    )?.[1]
    const modelInvocationOff = /^disable-model-invocation:\s*true$/m.test(
      frontmatter ?? "",
    )
    const dir = dirname(skillPath)
    const openaiPath = [
      `${dir}/agents/openai.yaml`,
      `${dir}/agents/openai.yml`,
    ].find((candidate) => pathSet.has(candidate))
    if (!openaiPath) {
      if (modelInvocationOff) {
        mismatches.push(
          `missing ${dir}/agents/openai.yaml with allow_implicit_invocation: false to match ${skillPath}`,
        )
      }
      continue
    }
    const implicitInvocationOff =
      /^\s*allow_implicit_invocation:\s*false(?:\s|$)/m.test(
        readContent(openaiPath),
      )
    if (modelInvocationOff !== implicitInvocationOff) {
      mismatches.push(
        modelInvocationOff
          ? `${openaiPath} must set allow_implicit_invocation: false to match ${skillPath}`
          : `${skillPath} must set disable-model-invocation: true to match ${openaiPath}`,
      )
    }
  }
  return mismatches
}

const repositoryFiles = listRepositoryFiles()
const skillManifests = repositoryFiles.filter((path) =>
  /^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(path),
)
const slimGuides = repositoryFiles.filter(
  (path) =>
    posix.matchesGlob(path, ".agents/skills/*-slim/SKILL.md") ||
    posix.matchesGlob(path, "docs/operations/*-slim.md"),
)
const inCheckout = checkoutMembership(repositoryFiles)
const guides = selectGuides(repositoryFiles)
const pathCheckedGuides = [...guides, RECORDS_GUIDE].filter((path) =>
  path.endsWith(".md"),
)

describe("agent guides", () => {
  it.each(slimGuides)("%s stays within the slim character limit", (path) => {
    // Count Unicode code points across the whole file, including front matter and newlines.
    const characters = Array.from(read(path)).length
    const budget = COORDINATION_GUIDES.has(path)
      ? COORDINATION_GUIDE_CHARACTER_BUDGET
      : SLIM_GUIDE_CHARACTER_BUDGET
    expect(
      characters,
      `${path} has ${String(characters)} characters (limit ${String(budget)}). Tighten ` +
        "it or move a rule to its narrowest home; keep every rule that prevents lost " +
        "or wrong work, and ask the owner when nothing can go.",
    ).toBeLessThanOrEqual(budget)
  })

  it(`keeps the root AGENTS.md within ${String(ROOT_GUIDE_WORD_BUDGET)} words`, () => {
    const words = read("AGENTS.md").split(/\s+/).filter(Boolean).length

    expect(
      words,
      `AGENTS.md is ${String(words)} words. Move a rule to its narrowest home ` +
        "(docs/operations/authoring-agent-instructions.md, Where it goes) rather than " +
        "deleting a live one; ask the owner when nothing can move.",
    ).toBeLessThanOrEqual(ROOT_GUIDE_WORD_BUDGET)
  })

  it.each([
    ["STY-101", true],
    ["_CHO-048_", true],
    ["IDA-001", true],
    ["_IDA-001_", true],
    ["XSTY-101", false],
    ["XIDA-001", false],
    ["STY-1010", false],
    ["IDA-0010", false],
  ])("reads %j as a record or idea ID: %s", (text, isRecordOrIdeaId) => {
    expect(text.match(RECORD_OR_IDEA_ID) !== null).toBe(isRecordOrIdeaId)
  })

  it("reads the repository's guides, skills, roles, lanes and agent definitions", () => {
    expect(guides).toEqual(
      expect.arrayContaining([
        "AGENTS.md",
        "apps/editor/AGENTS.md",
        "docs/CLAUDE.md",
        "apps/typescript-react-conventions.md",
        ".agents/lanes.md",
        ".agents/skills/threat-review/SKILL.md",
        ".agents/roles/code-reviewer.md",
        ".claude/agents/code-reviewer.md",
      ]),
    )
    expect(guides).not.toContain(RECORDS_GUIDE)
    expect(
      guides.filter((path) => BINARY_EXTENSIONS.has(extname(path))),
    ).toEqual([])
  })

  it.each(guides)("%s cites no backlog record or idea IDs", (path) => {
    expect(
      citedRecordOrIdeaIds(path),
      `${path} cites records or ideas: state the rule itself and cite its ADR; a ` +
        "delivery's history belongs in the record and its PR, and an idea belongs in " +
        "docs/ideas/. A deliberate example of the format goes in FORMAT_EXAMPLES.",
    ).toEqual([])
  })

  it.each(Object.entries(FORMAT_EXAMPLES))(
    "%s still shows its format example",
    (path, ids) => {
      const shown = read(path).match(RECORD_OR_IDEA_ID) ?? []
      expect(shown).toEqual(expect.arrayContaining([...ids]))
    },
  )

  it("detects missing, orphan or modified CLAUDE.md shims", () => {
    const contents: Record<string, string> = {
      "CLAUDE.md": "@AGENTS.md\n",
      "apps/bad/CLAUDE.md": "extra rules\n",
      "apps/orphan/CLAUDE.md": "@AGENTS.md\n",
    }
    const mismatches = claudeShimMismatches(
      [
        "AGENTS.md",
        "CLAUDE.md",
        "apps/missing/AGENTS.md",
        "apps/bad/AGENTS.md",
        "apps/bad/CLAUDE.md",
        "apps/orphan/CLAUDE.md",
      ],
      (path) => contents[path] ?? "",
    )
    expect(mismatches).toEqual([
      "missing apps/missing/CLAUDE.md for apps/missing/AGENTS.md",
      'apps/bad/CLAUDE.md must contain only "@AGENTS.md"',
      "orphan apps/orphan/CLAUDE.md without apps/orphan/AGENTS.md",
    ])
  })

  it("pairs every AGENTS.md with a sibling @AGENTS.md CLAUDE.md", () => {
    expect(claudeShimMismatches(repositoryFiles, read)).toEqual([])
  })

  it("extracts only concrete repo-root paths from prose code spans", () => {
    const sample = [
      "Read `apps/editor/AGENTS.md` and `docs/GLOSSARY.md`.",
      "Double backticks `` `apps/ignored/wrapped.ts` `` do not break `docs/AGENTS.md`.",
      "Ignore `apps/editor/src/features/<name>/`, `apps/editor/.env.local` and `pnpm editor:test src/styles`.",
      "<!-- `apps/commented/out.ts` -->",
      "```sh",
      "cat `apps/nonexistent/file.ts`",
      "```",
    ].join("\n")
    expect(repoRootPathsIn(sample)).toEqual([
      "apps/editor/AGENTS.md",
      "docs/GLOSSARY.md",
      "docs/AGENTS.md",
    ])
  })

  it("reads a path as in the checkout only when a listed file is or is under it", () => {
    const inSample = checkoutMembership([
      "apps/editor/AGENTS.md",
      "docs/adr/ADR-001.md",
    ])
    expect(
      [
        "apps/editor/AGENTS.md",
        "apps/editor",
        "apps/editor/",
        "docs/adr/../adr/ADR-001.md",
        ".",
      ].filter(inSample),
    ).toHaveLength(5)
    expect(["apps/edit", "../docs/adr/ADR-001.md"].filter(inSample)).toEqual([])
  })

  it.each(pathCheckedGuides)(
    "%s names only repo-root paths in the checkout",
    (path) => {
      const missing = repoRootPathsIn(read(path)).filter(
        (target) => !inCheckout(target),
      )
      expect(
        missing,
        `${path} cites a path that is neither tracked nor an untracked file outside .gitignore: update or remove it.`,
      ).toEqual([])
    },
  )

  it("detects SKILL.md disable-model-invocation mismatches with openai.yaml, both ways", () => {
    const disabled = "---\nname: x\ndisable-model-invocation: true\n---\n"
    const files: Record<string, string> = {
      ".agents/skills/ok/SKILL.md": disabled,
      ".agents/skills/ok/agents/openai.yaml":
        "policy:\n  allow_implicit_invocation: false\n",
      ".agents/skills/true/SKILL.md": disabled,
      ".agents/skills/true/agents/openai.yaml":
        "policy:\n  allow_implicit_invocation: true\n",
      ".agents/skills/commented/SKILL.md": disabled,
      ".agents/skills/commented/agents/openai.yml":
        "# allow_implicit_invocation: false\n",
      ".agents/skills/missing/SKILL.md": disabled,
      ".agents/skills/codex-only/SKILL.md": "---\nname: z\n---\n",
      ".agents/skills/codex-only/agents/openai.yaml":
        "policy:\n  allow_implicit_invocation: false\n",
    }
    expect(
      invocationPolicyMismatches(Object.keys(files), (p) => files[p] ?? ""),
    ).toEqual([
      ".agents/skills/true/agents/openai.yaml must set allow_implicit_invocation: false to match .agents/skills/true/SKILL.md",
      ".agents/skills/commented/agents/openai.yml must set allow_implicit_invocation: false to match .agents/skills/commented/SKILL.md",
      "missing .agents/skills/missing/agents/openai.yaml with allow_implicit_invocation: false to match .agents/skills/missing/SKILL.md",
      ".agents/skills/codex-only/SKILL.md must set disable-model-invocation: true to match .agents/skills/codex-only/agents/openai.yaml",
    ])
  })

  it("matches disable-model-invocation in SKILL.md with sibling openai.yaml policy", () => {
    expect(invocationPolicyMismatches(repositoryFiles, read)).toEqual([])
  })

  it.each(skillManifests)("%s has valid YAML front matter", (path) => {
    const frontmatter = /^---\n([\s\S]*?)\n---/.exec(read(path))?.[1]
    expect(
      frontmatter,
      `${path} must start with YAML front matter`,
    ).toBeTruthy()
    const parsed: unknown = parseYaml(frontmatter ?? "")
    expect(parsed).toEqual(
      expect.objectContaining({
        name: expect.any(String) as unknown,
        description: expect.any(String) as unknown,
      }),
    )
  })
})
