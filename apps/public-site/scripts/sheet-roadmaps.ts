/**
 * Reads the roadmaps from the Google Sheet, for `ROADMAPS_SOURCE` unset or `sheets`.
 * The first tab lists the roadmaps; each row's "Sheet" names the tab to load.
 * `includeDisabled` also loads roadmaps whose Enabled column is not "Yes" (local
 * dev only).
 */
import { appendFileSync } from "node:fs"
import type { Roadmap } from "../src/lib/types.ts"
import { parseCsv } from "./csv.ts"
import {
  hasColumn,
  parseRoadmap,
  parseRoadmapList,
  takeWarnings,
  type Worksheet,
} from "./parse-roadmap.ts"

// The gviz CSV export can fetch a tab by name. An unknown name silently
// returns the first tab, which callers detect by its "Sheet" column.
async function fetchTab(sheetId: string, name?: string): Promise<Worksheet> {
  const url = new URL(
    `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq`,
  )
  url.searchParams.set("tqx", "out:csv")
  url.searchParams.set("headers", "1")
  if (name) url.searchParams.set("sheet", name)

  const response = await fetch(url)
  const type = response.headers.get("content-type") ?? ""
  if (!response.ok || !type.includes("text/csv")) {
    throw new Error(
      `Unexpected ${String(response.status)} (${type}) from ${url.href}; is the sheet shared as "Anyone with the link can view"?`,
    )
  }
  return {
    name: name ?? "Roadmaps (first tab)",
    rows: parseCsv(await response.text()),
  }
}

const markdownCell = (text: string) =>
  text.replace(/[&<>|]/g, (c) =>
    c === "|" ? "\\|" : `&#${String(c.charCodeAt(0))};`,
  )

/**
 * Lists sheet warnings in the workflow run summary. GitHub only shows the
 * first few annotations per step, so there is one annotation pointing to it.
 */
function reportWarnings() {
  const warnings = takeWarnings()
  if (warnings.length === 0 || !process.env.GITHUB_ACTIONS) return
  console.log(
    `::warning title=Sheet check::${String(warnings.length)} sheet warning(s); see the run summary`,
  )
  const summary = process.env.GITHUB_STEP_SUMMARY
  if (!summary) return
  appendFileSync(
    summary,
    [
      "## Sheet warnings",
      "",
      "| Tab | Row | Problem |",
      "| --- | --- | --- |",
      ...warnings.map(
        (w) =>
          `| ${markdownCell(w.sheet)} | ${String(w.row ?? "")} | ${markdownCell(w.message)} |`,
      ),
      "",
    ].join("\n"),
  )
}

/** The enabled roadmaps (or all, with `includeDisabled`) of the sheet `sheetId`. */
export async function fetchSheetRoadmaps({
  sheetId,
  includeDisabled,
}: {
  sheetId: string
  includeDisabled: boolean
}): Promise<Roadmap[]> {
  try {
    const index = await fetchTab(sheetId)
    const roadmaps: Roadmap[] = []

    for (const listing of parseRoadmapList(index, { includeDisabled })) {
      const tab = await fetchTab(sheetId, listing.sheet)
      if (hasColumn(tab, "Sheet")) {
        throw new Error(
          `No tab named "${listing.sheet}"; check the Sheet column.`,
        )
      }
      const roadmap = parseRoadmap(listing, tab)
      if (roadmaps.some((r) => r.slug === roadmap.slug)) {
        throw new Error(`Two roadmaps share the URL slug "${roadmap.slug}"`)
      }
      roadmaps.push(roadmap)
    }

    if (roadmaps.length === 0) {
      throw new Error("No roadmaps found; refusing to overwrite the snapshot.")
    }
    return roadmaps
  } finally {
    reportWarnings()
  }
}
