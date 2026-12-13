/**
 * ADRs keep concise `Status`/`Date` metadata preambles, long Accepted ADRs lead with a
 * word-budgeted `## Binding rules` block synced with their latest amendment, and settled
 * UX analyses still referenced by live backlog records lead with a word-budgeted
 * `## Settled design` block (`.agents/skills/domain-modeling/ADR-FORMAT.md`,
 * `docs/AGENTS.md`).
 * Incident: PR #480 added `## Current summary` to four long ADRs on 2026-12-07; within
 * five days in-place amendments in `ADR-017` (`STY-166`) and `ADR-018` (`STY-112`) landed
 * without updating those summaries, delivery/review agents still loaded full ADR and
 * prototype histories, and `ADR-015`/`017`/`018` preambles had grown to 416–615 words of
 * chronological amendment prose above `## Binding rules`.
 * Accepted residuals (covered by `code-review` step 4): a stale summary under a bumped
 * watermark, inline edits inside an existing amendment section, and untagged Date updates
 * with no amendment heading.
 * Review by March 2027 whether this check caught stale summaries without false positives.
 */
import { readFileSync } from "node:fs"
import { basename, join } from "node:path"

import { describe, expect, it } from "vitest"

import { listRepositoryFiles, ROOT, SKIPPED_PROSE } from "./markdown-helpers.ts"

const ADR_LINE_THRESHOLD = 150
const ADR_PREAMBLE_WORD_BUDGET = 60
const ADR_SUMMARY_WORD_BUDGET = 650
const ANALYSIS_SUMMARY_WORD_BUDGET = 350
const AMENDMENT_HEADING = /^###[ \t]+(.+\bamendments?\b.*)$/gim
const ACCEPTED_STATUS = /^-[ \t]+Status:[ \t]*Accepted\b/m
const DATE_LINE = /^-[ \t]+Date:[ \t]*(.*(?:\r?\n[ \t]+\S.*)*)/m
const RECORD_ID = /\b(?:STY|CHO|DEF|EPC|ADR)-\d{3}\b/g

interface TopSection {
  heading: string
  bodyLines: string[]
  bodyText: string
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

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

function parseTopSections(markdown: string): {
  preamble: string
  maskedText: string
  sections: TopSection[]
} {
  const maskedText = maskSkippedProse(markdown)
  const rawLines = markdown.split(/\r?\n/)
  const maskedLines = maskedText.split(/\r?\n/)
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
    const bodyLines = rawLines
      .slice(entry.index + 1, nextIndex)
      .filter((line) => line.trim() !== "")
    const bodyText = rawLines.slice(entry.index + 1, nextIndex).join("\n")
    return { heading: entry.heading, bodyLines, bodyText }
  })

  return { preamble, maskedText, sections }
}

/** Shared structural check: unique first `##` summary block within its word budget. */
function checkTopSummarySection(
  path: string,
  sections: readonly TopSection[],
  heading: string,
  maxWords: number,
): { section: TopSection | undefined; issues: string[] } {
  const matches = sections.filter((section) => section.heading === heading)
  const section = matches[0]
  if (!section) {
    return { section: undefined, issues: [] }
  }

  const issues: string[] = []
  if (matches.length !== 1 || sections[0]?.heading !== heading) {
    issues.push(
      `${path} must have exactly one "## ${heading}" heading, placed as its first ## heading (found ${String(matches.length)}, first is "## ${sections[0]?.heading ?? ""}").`,
    )
  }

  const words = countWords(section.bodyText)
  if (words > maxWords) {
    issues.push(
      `${path} "## ${heading}" is ${String(words)} words (max ${String(maxWords)}). Tighten prose without dropping active invariants; ask the owner if nothing can be condensed.`,
    )
  }

  return { section, issues }
}

function lastAmendmentHeading(maskedText: string): string | undefined {
  const headings = [...maskedText.matchAll(AMENDMENT_HEADING)]
    .map((match) => match[1]?.trim() ?? "")
    .filter((heading) => heading !== "")
  return headings.at(-1)
}

function dateAmendmentIds(preamble: string): string[] {
  const dateBlock = DATE_LINE.exec(preamble)?.[1] ?? ""
  return [...dateBlock.matchAll(RECORD_ID)].map((match) => match[0])
}

function extractSyncedThrough(firstLine: string): string | undefined {
  const prefix = "_Synced through:"
  if (!firstLine.startsWith(prefix)) return undefined
  const semi = firstLine.indexOf(";", prefix.length)
  if (semi === -1) return undefined
  const value = firstLine.slice(prefix.length, semi).trim()
  return value === "" ? undefined : value
}

function preambleMetadataWords(preamble: string): number {
  const withoutTitle = preamble
    .split(/\r?\n/)
    .filter((line) => !/^#[ \t]/.test(line))
    .join("\n")
  return countWords(withoutTitle)
}

function checkAdrSummary(path: string, markdown: string): string[] {
  const { preamble, maskedText, sections } = parseTopSections(markdown)
  const { section: binding, issues } = checkTopSummarySection(
    path,
    sections,
    "Binding rules",
    ADR_SUMMARY_WORD_BUDGET,
  )

  const preambleWords = preambleMetadataWords(preamble)
  if (preambleWords > ADR_PREAMBLE_WORD_BUDGET) {
    issues.push(
      `${path} preamble metadata is ${String(preambleWords)} words (max ${String(ADR_PREAMBLE_WORD_BUDGET)}). Keep Status and Date concise (no amendment prose in the header; ADR-FORMAT.md).`,
    )
  }

  if (!binding) {
    const totalLines = countLines(markdown)
    if (ACCEPTED_STATUS.test(preamble) && totalLines > ADR_LINE_THRESHOLD) {
      issues.push(
        `${path} is an Accepted ADR with ${String(totalLines)} lines (>${String(ADR_LINE_THRESHOLD)}) and lacks "## Binding rules" as its first ## heading.`,
      )
    }
    return issues
  }

  const expectedHeading = lastAmendmentHeading(maskedText) ?? "initial decision"
  const dateIds = dateAmendmentIds(preamble)
  const missingFromHeading = dateIds.filter(
    (id) => !expectedHeading.includes(id),
  )
  const expectedSync =
    missingFromHeading.length > 0
      ? `${expectedHeading}, ${missingFromHeading.join(" / ")}`
      : expectedHeading

  const synced = extractSyncedThrough(binding.bodyLines[0] ?? "")
  if (synced === undefined) {
    issues.push(
      `${path} "## Binding rules" must open with "_Synced through: ${expectedSync}; sections below are authoritative on conflict._"`,
    )
    return issues
  }

  if (!synced.includes(expectedHeading)) {
    issues.push(
      `${path} "## Binding rules" is synced through "${synced}", but the latest amendment heading is "${expectedHeading}": update ## Binding rules and its watermark in the same change.`,
    )
  } else {
    const missingDateId = dateIds.find((id) => !synced.includes(id))
    if (missingDateId !== undefined) {
      issues.push(
        `${path} "## Binding rules" is synced through "${synced}", but the Date line names later amendment "${missingDateId}": update ## Binding rules and its watermark in the same change.`,
      )
    }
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
    ANALYSIS_SUMMARY_WORD_BUDGET,
  )

  if (!settled && hasOutcome && referencedByLiveBacklog) {
    issues.push(
      `${path} has "## Outcome" and is referenced by a live backlog record, so it needs a top "## Settled design" block (<= ${String(ANALYSIS_SUMMARY_WORD_BUDGET)} words).`,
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

const LONG_ADR_PADDING = Array.from(
  { length: ADR_LINE_THRESHOLD + 5 },
  (_, i) => `line ${String(i)}`,
).join("\n")

describe("shared top-summary section guard", () => {
  it.each([
    [
      "misplaced heading",
      "# Example\n\n## Context\n\n## Binding rules\n\n- rule\n",
      'must have exactly one "## Binding rules" heading, placed as its first ## heading',
    ],
    [
      "duplicate heading",
      "# Example\n\n## Binding rules\n\n- a\n\n## Binding rules\n\n- b\n",
      'must have exactly one "## Binding rules" heading, placed as its first ## heading',
    ],
    [
      "over word budget",
      `# Example\n\n## Binding rules\n\n${Array.from({ length: ADR_SUMMARY_WORD_BUDGET + 1 }, () => "word").join(" ")}\n`,
      `${String(ADR_SUMMARY_WORD_BUDGET + 1)} words (max ${String(ADR_SUMMARY_WORD_BUDGET)})`,
    ],
  ])("flags %s", (_label, markdown, expectedMessage) => {
    expect(
      checkTopSummarySection(
        "doc.md",
        parseTopSections(markdown).sections,
        "Binding rules",
        ADR_SUMMARY_WORD_BUDGET,
      ).issues,
    ).toEqual([expect.stringContaining(expectedMessage)])
  })
})

describe("ADR binding rules summaries", () => {
  it.each([
    [
      "missing on Accepted ADR >150 lines",
      `# ADR-099\n\n- Status: Accepted\n\n## Decision\n\n${LONG_ADR_PADDING}\n`,
      ['lacks "## Binding rules"'],
    ],
    [
      "exempt on Proposed ADR >150 lines",
      `# ADR-099\n\n- Status: Proposed\n\n## Decision\n\n${LONG_ADR_PADDING}\n`,
      [],
    ],
    [
      "preamble metadata at exact 60-word limit",
      `# ADR-099: Example\n\n- Status: Accepted\n- Date: 2026-12-01 ${Array.from({ length: ADR_PREAMBLE_WORD_BUDGET - 6 }, () => "word").join(" ")}\n\n## Decision\n`,
      [],
    ],
    [
      "preamble metadata one word over 60-word limit",
      `# ADR-099: Example\n\n- Status: Accepted\n- Date: 2026-12-01 ${Array.from({ length: ADR_PREAMBLE_WORD_BUDGET - 5 }, () => "word").join(" ")}\n\n## Decision\n`,
      [
        `preamble metadata is ${String(ADR_PREAMBLE_WORD_BUDGET + 1)} words (max ${String(ADR_PREAMBLE_WORD_BUDGET)})`,
      ],
    ],
    [
      "missing watermark",
      "# ADR-099\n\n- Status: Accepted\n- Date: 2026-12-01\n\n## Binding rules\n\n- Rule.\n\n## Decision\n",
      ['must open with "_Synced through: initial decision;'],
    ],
    [
      "stale amendment heading",
      "# ADR-099\n\n- Status: Accepted\n- Date: 2026-12-01 (last amended 2026-12-02, STY-002)\n\n## Binding rules\n\n_Synced through: STY-001 amendments; sections below are authoritative on conflict._\n\n## Decision\n\n### STY-001 amendments\n\n### STY-002 amendments\n",
      ['latest amendment heading is "STY-002 amendments"'],
    ],
    [
      "stale Date amendment under last-amended format",
      "# ADR-099\n\n- Status: Accepted\n- Date: 2026-12-01 (last amended 2026-12-02, STY-002)\n\n## Binding rules\n\n_Synced through: STY-001 amendments; sections below are authoritative on conflict._\n\n## Decision\n\n### STY-001 amendments\n\n## Consequences\n",
      ['Date line names later amendment "STY-002"'],
    ],
    [
      "stale second ID in joint Date amendment",
      "# ADR-099\n\n- Status: Accepted\n- Date: 2026-12-01 (last amended 2026-12-02, STY-001 / STY-002)\n\n## Binding rules\n\n_Synced through: STY-001 amendments; sections below are authoritative on conflict._\n\n## Decision\n\n### STY-001 amendments\n",
      ['Date line names later amendment "STY-002"'],
    ],
    [
      "ignores fenced amendment heading and accepts comma-containing headings",
      "# ADR-099\n\n- Status: Accepted\n- Date: 2026-12-01 (last amended 2026-12-03, STY-003)\n\n## Binding rules\n\n_Synced through: STY-001, STY-002 amendments, STY-003; sections below are authoritative on conflict._\n\n## Decision\n\n### STY-001, STY-002 amendments\n\n```md\n### STY-999 amendments inside code fence\n```\n",
      [],
    ],
  ])("handles %s", (_label, markdown, expectedFragments) => {
    const issues = checkAdrSummary("ADR-099.md", markdown)
    expect(issues).toHaveLength(expectedFragments.length)
    for (const [idx, fragment] of expectedFragments.entries()) {
      expect(issues[idx]).toContain(fragment)
    }
  })

  it("scans Accepted long ADRs without silently dropping Status parsing", () => {
    const adr015 = adrFiles.find((path) => path.includes("ADR-015-"))
    expect(adr015).toBeDefined()
    const parsed = parseTopSections(read(adr015 ?? ""))
    expect(ACCEPTED_STATUS.test(parsed.preamble)).toBe(true)
    expect(parsed.sections[0]?.heading).toBe("Binding rules")

    const withBindingRules = adrFiles.filter(
      (path) =>
        parseTopSections(read(path)).sections[0]?.heading === "Binding rules",
    )
    expect(withBindingRules.length).toBeGreaterThanOrEqual(11)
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
    expect(referencedUxAnalyses).toContain(
      "members-and-assignments-ux-analysis.md",
    )
  })

  it.each(uxAnalysisFiles)(
    "%s satisfies the Settled design summary contract",
    (path) => {
      const referenced = referencedUxAnalyses.has(basename(path))
      expect(checkSettledUxAnalysis(path, read(path), referenced)).toEqual([])
    },
  )
})
