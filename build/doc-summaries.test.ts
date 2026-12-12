/**
 * Long Accepted ADRs lead with a capped `## Binding rules` block synced with their
 * latest amendment, and settled UX analyses still referenced by live backlog records
 * lead with a capped `## Settled design` block (`.agents/skills/domain-modeling/ADR-FORMAT.md`,
 * `docs/AGENTS.md`).
 * Incident: PR #480 added `## Current summary` to four long ADRs on 2026-12-07; within
 * five days in-place amendments in `ADR-017` (`STY-166`) and `ADR-018` (`STY-112`) landed
 * without updating those summaries, and delivery/review agents still loaded full ADR and
 * prototype histories.
 * Review by March 2027 whether this check caught stale summaries without false positives.
 */
import { readFileSync } from "node:fs"
import { basename, join } from "node:path"

import { describe, expect, it } from "vitest"

import { listRepositoryFiles, ROOT, SKIPPED_PROSE } from "./markdown-helpers.ts"

const ADR_LINE_THRESHOLD = 150
const SUMMARY_MAX_LINES = 30
const AMENDMENT_HEADING = /^###[ \t]+(.+\bamendments?\b.*)$/gim
const ACCEPTED_STATUS = /^-[ \t]+Status:[ \t]*Accepted\b/m
const DATE_LINE = /^-[ \t]+Date:[ \t]*(.*(?:\r?\n[ \t]+\S.*)*)/m
const RECORD_ID = /\b(?:STY|CHO|DEF|EPC|ADR)-\d{3}\b/g

interface TopSection {
  heading: string
  bodyLines: string[]
  maskedBody: string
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
    const line = maskedLines[i] ?? ""
    if (/^##[ \t]/.test(line)) {
      const heading = line.slice(2).trim()
      if (heading !== "") {
        headingIndices.push({ index: i, heading })
      }
    }
  }

  const firstIndex = headingIndices[0]?.index ?? rawLines.length
  const preamble = maskedLines.slice(0, firstIndex).join("\n")
  const sections: TopSection[] = headingIndices.map((entry, idx) => {
    const nextIndex = headingIndices[idx + 1]?.index ?? rawLines.length
    const bodyLines = trimBlankLines(rawLines.slice(entry.index + 1, nextIndex))
    const maskedBody = maskedLines.slice(entry.index + 1, nextIndex).join("\n")
    return { heading: entry.heading, bodyLines, maskedBody }
  })

  return { preamble, sections }
}

/** Shared structural check for a capped top summary block (`## Binding rules` or `## Settled design`). */
function checkTopSummarySection(
  path: string,
  sections: readonly TopSection[],
  heading: string,
): { section: TopSection | undefined; issues: string[] } {
  const matches = sections.filter((section) => section.heading === heading)
  const issues: string[] = []
  if (matches.length > 1) {
    issues.push(
      `${path} has ${String(matches.length)} "## ${heading}" headings: keep only one.`,
    )
  }

  const section = matches[0]
  if (!section) {
    return { section: undefined, issues }
  }

  if (sections[0]?.heading !== heading) {
    issues.push(
      `${path} must place "## ${heading}" as its first ## heading (found "## ${sections[0]?.heading ?? ""}").`,
    )
  }

  if (section.bodyLines.length === 0) {
    issues.push(`${path} "## ${heading}" must not be empty.`)
  } else if (section.bodyLines.length > SUMMARY_MAX_LINES) {
    issues.push(
      `${path} "## ${heading}" is ${String(section.bodyLines.length)} lines (max ${String(SUMMARY_MAX_LINES)}).`,
    )
  }

  return { section, issues }
}

function amendmentHeadingsIn(maskedText: string): string[] {
  return [...maskedText.matchAll(AMENDMENT_HEADING)]
    .map((match) => match[1]?.trim() ?? "")
    .filter((heading) => heading !== "")
}

function lastDateAmendmentId(preamble: string): string | undefined {
  const dateBlock = DATE_LINE.exec(preamble)?.[1] ?? ""
  const clauses = dateBlock.split(";")
  for (let i = clauses.length - 1; i >= 0; i -= 1) {
    const clause = clauses[i] ?? ""
    const firstId = clause.match(RECORD_ID)?.[0]
    if (firstId !== undefined) return firstId
  }
  return undefined
}

function extractSyncedThrough(firstLine: string): string | undefined {
  const prefix = "_Synced through:"
  if (!firstLine.startsWith(prefix)) return undefined
  const semi = firstLine.indexOf(";", prefix.length)
  if (semi === -1) return undefined
  const value = firstLine.slice(prefix.length, semi).trim()
  return value === "" ? undefined : value
}

function checkAdrSummary(path: string, markdown: string): string[] {
  const { preamble, sections } = parseTopSections(markdown)
  const issues: string[] = []

  if (sections.some((section) => section.heading === "Current summary")) {
    issues.push(
      `${path} uses retired "## Current summary": replace with "## Binding rules" (ADR-FORMAT.md).`,
    )
  }

  for (const section of sections) {
    if (section.heading === "Decision") continue
    for (const misplaced of amendmentHeadingsIn(section.maskedBody)) {
      issues.push(
        `${path} places "### ${misplaced}" under "## ${section.heading}": append amendment headings at the end of "## Decision" (ADR-FORMAT.md).`,
      )
    }
  }

  const { section: binding, issues: sectionIssues } = checkTopSummarySection(
    path,
    sections,
    "Binding rules",
  )
  issues.push(...sectionIssues)

  const isAccepted = ACCEPTED_STATUS.test(preamble)
  const totalLines = countLines(markdown)
  if (!binding) {
    if (isAccepted && totalLines > ADR_LINE_THRESHOLD) {
      issues.push(
        `${path} is an Accepted ADR with ${String(totalLines)} lines (>${String(ADR_LINE_THRESHOLD)}) and lacks "## Binding rules" as its first ## heading.`,
      )
    }
    return issues
  }

  const decision = sections.find((section) => section.heading === "Decision")
  const decisionAmendments = decision
    ? amendmentHeadingsIn(decision.maskedBody)
    : []
  const expectedHeading = decisionAmendments.at(-1) ?? "initial decision"
  const lastDateId = lastDateAmendmentId(preamble)
  const expectedSync =
    lastDateId !== undefined && !expectedHeading.includes(lastDateId)
      ? `${expectedHeading}, ${lastDateId}`
      : expectedHeading

  const synced = extractSyncedThrough(binding.bodyLines[0] ?? "")
  if (synced === undefined) {
    issues.push(
      `${path} "## Binding rules" must open with "_Synced through: ${expectedSync}; sections below are authoritative on conflict._"`,
    )
    return issues
  }

  const headingMatches =
    synced === expectedHeading ||
    (synced.startsWith(`${expectedHeading},`) &&
      synced.slice(expectedHeading.length + 1).trim() !== "")
  if (!headingMatches) {
    issues.push(
      `${path} "## Binding rules" is synced through "${synced}", but the latest amendment heading in "## Decision" is "${expectedHeading}": update ## Binding rules and its watermark in the same change.`,
    )
  } else if (lastDateId !== undefined && !synced.includes(lastDateId)) {
    issues.push(
      `${path} "## Binding rules" is synced through "${synced}", but the Date line names later amendment "${lastDateId}": update ## Binding rules and its watermark in the same change.`,
    )
  }

  return issues
}

function checkSettledUxAnalysis(
  path: string,
  markdown: string,
  referencedByLiveBacklog: boolean,
): string[] {
  const { sections } = parseTopSections(markdown)
  const hasOutcome = sections.some((section) => section.heading === "Outcome")
  const { section: settled, issues } = checkTopSummarySection(
    path,
    sections,
    "Settled design",
  )

  if (!settled && hasOutcome && referencedByLiveBacklog) {
    issues.push(
      `${path} has "## Outcome" and is referenced by a live backlog record, so it needs a top "## Settled design" block (<= ${String(SUMMARY_MAX_LINES)} lines).`,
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
    const pattern = new RegExp(
      `(?<![A-Za-z0-9_.-])${escaped}(?![A-Za-z0-9_-]|\\.[A-Za-z0-9])`,
    )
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

describe("shared top-summary section guard", () => {
  it("flags duplicate, misplaced, empty and over-cap summary blocks", () => {
    const duplicateAndEmpty = [
      "# Example",
      "",
      "## Context",
      "",
      "## Binding rules",
      "",
      "## Binding rules",
      "",
      "- rule",
    ].join("\n")
    expect(
      checkTopSummarySection(
        "doc.md",
        parseTopSections(duplicateAndEmpty).sections,
        "Binding rules",
      ).issues,
    ).toEqual([
      expect.stringContaining('has 2 "## Binding rules" headings'),
      expect.stringContaining('first ## heading (found "## Context")'),
      expect.stringContaining("must not be empty"),
    ])

    const overCap = [
      "# Example",
      "",
      "## Binding rules",
      "",
      ...Array.from({ length: 31 }, (_, i) => `- Line ${String(i)}`),
      "",
      "## Decision",
    ].join("\n")
    expect(
      checkTopSummarySection(
        "doc.md",
        parseTopSections(overCap).sections,
        "Binding rules",
      ).issues,
    ).toEqual([expect.stringContaining("31 lines (max 30)")])
  })
})

describe("ADR binding rules summaries", () => {
  it("flags missing, retired, misplaced-amendment, missing-watermark and stale-watermark ADRs", () => {
    const padding = Array.from(
      { length: 155 },
      (_, i) => `line ${String(i)}`,
    ).join("\n")

    const missing = `# ADR-099: Example\n\n- Status: Accepted\n\n## Decision\n\n${padding}\n`
    expect(checkAdrSummary("ADR-099.md", missing)).toEqual([
      expect.stringContaining('lacks "## Binding rules"'),
    ])

    const missingWatermark = [
      "# ADR-099: Example",
      "",
      "- Status: Accepted",
      "- Date: 2026-12-01",
      "",
      "## Binding rules",
      "",
      "- Rule without watermark.",
      "",
      "## Decision",
      "",
      padding,
    ].join("\n")
    expect(checkAdrSummary("ADR-099.md", missingWatermark)).toEqual([
      expect.stringContaining(
        'must open with "_Synced through: initial decision;',
      ),
    ])

    const staleHeading = [
      "# ADR-099: Example",
      "",
      "- Status: Accepted",
      "- Date: 2026-12-01 (amended in STY-001; STY-002)",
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
    expect(checkAdrSummary("ADR-099.md", staleHeading)).toEqual([
      expect.stringContaining(
        'latest amendment heading in "## Decision" is "STY-002 amendments"',
      ),
    ])

    const staleDateAmendment = [
      "# ADR-099: Example",
      "",
      "- Status: Accepted",
      "- Date: 2026-12-01 (amended in STY-001: x; amended in STY-002: residual on STY-001)",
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
      "## Consequences",
      "",
      padding,
    ].join("\n")
    expect(checkAdrSummary("ADR-099.md", staleDateAmendment)).toEqual([
      expect.stringContaining('Date line names later amendment "STY-002"'),
    ])

    const commaHeading = [
      "# ADR-099: Example",
      "",
      "- Status: Accepted",
      "- Date: 2026-12-01 (amended in STY-001; STY-002; STY-003)",
      "",
      "## Binding rules",
      "",
      "_Synced through: STY-001, STY-002 amendments, STY-003; sections below are authoritative on conflict._",
      "",
      "- Rule one.",
      "",
      "## Decision",
      "",
      "### STY-001, STY-002 amendments",
      "",
      padding,
    ].join("\n")
    expect(checkAdrSummary("ADR-099.md", commaHeading)).toEqual([])

    const retiredAndMisplacedAmendment = [
      "# ADR-099: Example",
      "",
      "- Status: Accepted",
      "- Date: 2026-12-01",
      "",
      "## Binding rules",
      "",
      "_Synced through: initial decision; sections below are authoritative on conflict._",
      "",
      "- Rule one.",
      "",
      "## Current summary",
      "",
      "## Decision",
      "",
      "```md",
      "### STY-999 amendments inside code fence are ignored",
      "```",
      "",
      "## Options",
      "",
      "### STY-010 amendments",
    ].join("\n")
    expect(checkAdrSummary("ADR-099.md", retiredAndMisplacedAmendment)).toEqual(
      [
        expect.stringContaining('retired "## Current summary"'),
        expect.stringContaining(
          'places "### STY-010 amendments" under "## Options"',
        ),
      ],
    )

    const proposedLong = `# ADR-099: Example\n\n- Status: Proposed\n\n## Decision\n\n${padding}\n`
    expect(checkAdrSummary("ADR-099.md", proposedLong)).toEqual([])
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
  it("flags missing Settled design blocks and matches live backlog filenames strictly", () => {
    const missing = "# Example\n\n## Readers\n\n## Outcome\n\nDecided.\n"
    expect(checkSettledUxAnalysis("a.md", missing, true)).toEqual([
      expect.stringContaining('needs a top "## Settled design" block'),
    ])
    expect(checkSettledUxAnalysis("a.md", missing, false)).toEqual([])

    const refs = liveBacklogReferencedAnalyses(
      ["docs/backlog/a.md"],
      () =>
        [
          "See `docs/analysis/foo-ux-analysis/foo-ux-prototypes.html`,",
          "`bar-foo-ux-analysis.md`, `foo-ux-analysis.md.bak`,",
          "```md",
          "fenced-ux-analysis.md",
          "```",
          "See docs/analysis/dot-ux-analysis.md.",
          "and [bar](../../analysis/bar-ux-analysis.md#outcome).",
        ].join("\n"),
      [
        "foo-ux-analysis.md",
        "bar-ux-analysis.md",
        "dot-ux-analysis.md",
        "fenced-ux-analysis.md",
      ],
    )
    expect([...refs]).toEqual(["bar-ux-analysis.md", "dot-ux-analysis.md"])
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
