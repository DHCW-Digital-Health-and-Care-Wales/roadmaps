/**
 * Long Accepted ADRs lead with a capped `## Binding rules` block synced with their
 * latest amendment, and settled UX analyses still referenced by live backlog records
 * lead with a capped `## Settled design` block (`.agents/skills/domain-modeling/ADR-FORMAT.md`,
 * `docs/AGENTS.md`).
 * Incident: PR #480 added `## Current summary` to four long ADRs on 2026-12-07; within
 * five days in-place amendments in `ADR-017` and `ADR-018` landed without updating those
 * summaries, and delivery/review agents still loaded full ADR and prototype histories.
 * Review by March 2027 whether this check caught stale summaries without false positives.
 */
import { readFileSync } from "node:fs"
import { basename, join } from "node:path"

import { describe, expect, it } from "vitest"

import { listRepositoryFiles, ROOT, SKIPPED_PROSE } from "./markdown-helpers.ts"

const ADR_LINE_THRESHOLD = 150
const SUMMARY_MAX_LINES = 30
const SYNCED_THROUGH = /^_Synced through:\s*([^;]+?);/
const AMENDMENT_HEADING = /^###[ \t]+(.+\bamendments?\b.*)$/gim
const ACCEPTED_STATUS = /^-[ \t]+Status:[ \t]*Accepted\b/m

interface TopSection {
  heading: string
  bodyLines: string[]
}

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8")
}

/** Blank code fences and HTML comments while preserving every line break 1-to-1. */
function maskSkippedProse(markdown: string): string {
  return markdown.replace(SKIPPED_PROSE, (match) => match.replace(/[^\n]/g, ""))
}

function countLines(markdown: string): number {
  if (markdown === "") return 0
  return markdown.replace(/\r?\n$/, "").split(/\r?\n/).length
}

function trimBlankLines(lines: readonly string[]): string[] {
  let start = 0
  let end = lines.length
  while (start < end && lines[start]?.trim() === "") start += 1
  while (end > start && lines[end - 1]?.trim() === "") end -= 1
  return lines.slice(start, end)
}

function parseTopSections(markdown: string): {
  preamble: string
  sections: TopSection[]
} {
  const rawLines = markdown.split(/\r?\n/)
  const maskedLines = maskSkippedProse(markdown).split(/\r?\n/)
  const headingIndices: { index: number; heading: string }[] = []

  for (let i = 0; i < maskedLines.length; i += 1) {
    const match = /^##[ \t]+(.+?)[ \t]*$/.exec(maskedLines[i] ?? "")
    if (match?.[1] !== undefined) {
      headingIndices.push({ index: i, heading: match[1] })
    }
  }

  const firstIndex = headingIndices[0]?.index ?? rawLines.length
  const preamble = maskedLines.slice(0, firstIndex).join("\n")
  const sections: TopSection[] = headingIndices.map((entry, idx) => {
    const nextIndex = headingIndices[idx + 1]?.index ?? rawLines.length
    const bodyLines = trimBlankLines(rawLines.slice(entry.index + 1, nextIndex))
    return { heading: entry.heading, bodyLines }
  })

  return { preamble, sections }
}

function latestAmendmentHeading(markdown: string): string {
  const masked = maskSkippedProse(markdown)
  const matches = [...masked.matchAll(AMENDMENT_HEADING)]
  const last = matches.at(-1)?.[1]?.trim()
  return last ?? "initial decision"
}

function checkAdrSummary(path: string, markdown: string): string[] {
  const issues: string[] = []
  const { preamble, sections } = parseTopSections(markdown)

  if (sections.some((section) => section.heading === "Current summary")) {
    issues.push(
      `${path} uses retired "## Current summary": replace with "## Binding rules" (ADR-FORMAT.md).`,
    )
  }

  const bindings = sections.filter(
    (section) => section.heading === "Binding rules",
  )
  if (bindings.length > 1) {
    issues.push(
      `${path} has ${String(bindings.length)} "## Binding rules" headings: keep only one.`,
    )
  }
  const binding = bindings[0]
  const isAccepted = ACCEPTED_STATUS.test(preamble)
  const totalLines = countLines(markdown)
  const requiresSummary = isAccepted && totalLines > ADR_LINE_THRESHOLD

  if (!binding) {
    if (requiresSummary) {
      issues.push(
        `${path} is an Accepted ADR with ${String(totalLines)} lines (>${String(ADR_LINE_THRESHOLD)}) and lacks "## Binding rules" as its first ## heading.`,
      )
    }
    return issues
  }

  if (sections[0]?.heading !== "Binding rules") {
    issues.push(
      `${path} must place "## Binding rules" as its first ## heading (found "## ${sections[0]?.heading ?? ""}").`,
    )
  }

  if (binding.bodyLines.length === 0) {
    issues.push(`${path} "## Binding rules" must not be empty.`)
  } else if (binding.bodyLines.length > SUMMARY_MAX_LINES) {
    issues.push(
      `${path} "## Binding rules" is ${String(binding.bodyLines.length)} lines (max ${String(SUMMARY_MAX_LINES)}).`,
    )
  }

  const expectedSync = latestAmendmentHeading(markdown)
  const firstLine = binding.bodyLines[0] ?? ""
  const syncMatch = SYNCED_THROUGH.exec(firstLine)
  if (!syncMatch?.[1]) {
    issues.push(
      `${path} "## Binding rules" must open with "_Synced through: ${expectedSync}; sections below are authoritative on conflict._"`,
    )
  } else if (syncMatch[1].trim() !== expectedSync) {
    issues.push(
      `${path} "## Binding rules" is synced through "${syncMatch[1].trim()}", but the latest amendment heading is "${expectedSync}": update ## Binding rules and its watermark in the same change.`,
    )
  }

  return issues
}

function checkSettledUxAnalysis(
  path: string,
  markdown: string,
  referencedByLiveBacklog: boolean,
): string[] {
  const issues: string[] = []
  const { sections } = parseTopSections(markdown)
  const hasOutcome = sections.some((section) => section.heading === "Outcome")
  const settledList = sections.filter(
    (section) => section.heading === "Settled design",
  )
  if (settledList.length > 1) {
    issues.push(
      `${path} has ${String(settledList.length)} "## Settled design" headings: keep only one.`,
    )
  }
  const settled = settledList[0]

  if (!settled) {
    if (hasOutcome && referencedByLiveBacklog) {
      issues.push(
        `${path} has "## Outcome" and is referenced by a live backlog record, so it needs a top "## Settled design" block (<= ${String(SUMMARY_MAX_LINES)} lines).`,
      )
    }
    return issues
  }

  if (sections[0]?.heading !== "Settled design") {
    issues.push(
      `${path} must place "## Settled design" as its first ## heading (found "## ${sections[0]?.heading ?? ""}").`,
    )
  }

  if (settled.bodyLines.length === 0) {
    issues.push(`${path} "## Settled design" must not be empty.`)
  } else if (settled.bodyLines.length > SUMMARY_MAX_LINES) {
    issues.push(
      `${path} "## Settled design" is ${String(settled.bodyLines.length)} lines (max ${String(SUMMARY_MAX_LINES)}).`,
    )
  }

  return issues
}

function liveBacklogReferencedAnalyses(
  liveBacklogFiles: readonly string[],
  readContent: (path: string) => string,
  analysisFilenames: readonly string[],
): Set<string> {
  const referenced = new Set<string>()
  const combinedLiveProse = liveBacklogFiles
    .map((path) => maskSkippedProse(readContent(path)))
    .join("\n")

  for (const filename of analysisFilenames) {
    const escaped = filename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const pattern = new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`)
    if (pattern.test(combinedLiveProse)) {
      referenced.add(filename)
    }
  }
  return referenced
}

const adrFiles = listRepositoryFiles("docs/adr/ADR-*.md").filter((path) =>
  /^docs\/adr\/ADR-\d+/.test(path),
)
const uxAnalysisFiles = listRepositoryFiles("docs/analysis/*-ux-analysis.md")
const liveBacklogFiles = listRepositoryFiles("docs/backlog/*.md").filter(
  (path) =>
    !path.startsWith("docs/backlog/_archive/") &&
    !path.startsWith("docs/backlog/_templates/"),
)
const referencedUxAnalyses = liveBacklogReferencedAnalyses(
  liveBacklogFiles,
  read,
  uxAnalysisFiles.map((path) => basename(path)),
)

describe("ADR binding rules summaries", () => {
  it("flags missing, misplaced, over-cap, retired and stale-watermark ADR summaries", () => {
    const padding = Array.from(
      { length: 155 },
      (_, i) => `line ${String(i)}`,
    ).join("\n")

    const missing = `# ADR-099: Example\n\n- Status: Accepted\n\n## Decision\n\n${padding}\n`
    expect(checkAdrSummary("ADR-099.md", missing)).toEqual([
      expect.stringContaining('lacks "## Binding rules"'),
    ])

    const staleWatermark = [
      "# ADR-099: Example",
      "",
      "- Status: Accepted",
      "",
      "## Binding rules",
      "",
      "_Synced through: STY-001 amendments; sections below are authoritative on conflict._",
      "",
      "- Rule one.",
      "",
      "## Decision",
      "",
      "### STY-001 amendments",
      "",
      "### STY-002 amendments",
      "",
      padding,
    ].join("\n")
    expect(checkAdrSummary("ADR-099.md", staleWatermark)).toEqual([
      expect.stringContaining(
        'latest amendment heading is "STY-002 amendments"',
      ),
    ])

    const overCap = [
      "# ADR-099: Example",
      "",
      "- Status: Accepted",
      "",
      "## Binding rules",
      "",
      "_Synced through: initial decision; sections below are authoritative on conflict._",
      ...Array.from({ length: 31 }, (_, i) => `- Rule ${String(i)}`),
      "",
      "## Decision",
      "",
      padding,
    ].join("\n")
    expect(checkAdrSummary("ADR-099.md", overCap)).toEqual([
      expect.stringContaining("32 lines (max 30)"),
    ])

    const retiredAndMisplaced = [
      "# ADR-099: Example",
      "",
      "- Status: Accepted",
      "",
      "## Context",
      "",
      "## Current summary",
      "",
      "## Binding rules",
      "",
      "_Synced through: initial decision; sections below are authoritative on conflict._",
      "",
      "- Rule one.",
      "",
      "```md",
      "### STY-999 amendments inside code fence are ignored",
      "```",
    ].join("\n")
    expect(checkAdrSummary("ADR-099.md", retiredAndMisplaced)).toEqual([
      expect.stringContaining('retired "## Current summary"'),
      expect.stringContaining('first ## heading (found "## Context")'),
    ])

    const shortProposed =
      "# ADR-099: Example\n\n- Status: Proposed\n\n## Decision\n\n" + padding
    expect(checkAdrSummary("ADR-099.md", shortProposed)).toEqual([])
  })

  it("scans the repository's ADRs", () => {
    expect(adrFiles.length).toBeGreaterThan(0)
  })

  it.each(adrFiles)(
    "%s satisfies the Binding rules summary contract",
    (path) => {
      expect(checkAdrSummary(path, read(path))).toEqual([])
    },
  )
})

describe("settled UX analysis summaries", () => {
  it("flags missing, misplaced and over-cap Settled design blocks and ignores prototype-folder paths", () => {
    const missing = "# Example\n\n## Readers\n\n## Outcome\n\nDecided.\n"
    expect(checkSettledUxAnalysis("a.md", missing, true)).toEqual([
      expect.stringContaining('needs a top "## Settled design" block'),
    ])
    expect(checkSettledUxAnalysis("a.md", missing, false)).toEqual([])

    const misplacedOverCap = [
      "# Example",
      "",
      "## Readers",
      "",
      "## Settled design",
      "",
      ...Array.from({ length: 31 }, (_, i) => `- Point ${String(i)}`),
      "",
      "## Outcome",
    ].join("\n")
    expect(checkSettledUxAnalysis("a.md", misplacedOverCap, true)).toEqual([
      expect.stringContaining('first ## heading (found "## Readers")'),
      expect.stringContaining("31 lines (max 30)"),
    ])

    const refs = liveBacklogReferencedAnalyses(
      ["docs/backlog/a.md"],
      () =>
        "See `docs/analysis/foo-ux-analysis/foo-ux-prototypes.html` and [bar](../../analysis/bar-ux-analysis.md).",
      ["foo-ux-analysis.md", "bar-ux-analysis.md"],
    )
    expect([...refs]).toEqual(["bar-ux-analysis.md"])
  })

  it("scans the repository's UX analyses and live backlog", () => {
    expect(uxAnalysisFiles.length).toBeGreaterThan(0)
    expect(liveBacklogFiles).toContain("docs/backlog/README.md")
    expect(referencedUxAnalyses.size).toBeGreaterThan(0)
  })

  it.each(uxAnalysisFiles)(
    "%s satisfies the Settled design summary contract",
    (path) => {
      const referenced = referencedUxAnalyses.has(basename(path))
      expect(checkSettledUxAnalysis(path, read(path), referenced)).toEqual([])
    },
  )
})
