/**
 * Turns Google Sheet tabs into roadmaps. Used by sheet-roadmaps.ts at build
 * time. The first tab lists the roadmaps, one per row, and its "Sheet" column
 * names the tab holding that roadmap's cards. See README.md for the columns.
 * It is the sheet's adapter to the snapshot (src/lib/types.ts), which any other
 * source fills the same way.
 */
import { levelOf, settleLevels } from "../src/lib/outline.ts"
import {
  DEFAULT_COLOUR,
  PLACEMENT_IDS,
  type CategoryRef,
  type Localised,
  type OrganisationRef,
  type Outlines,
  type Placement,
  type Roadmap,
  type RoadmapItem,
  type RoadmapMeta,
} from "../src/lib/types.ts"
import { fold } from "../src/lib/text.ts"
import { SHEET_CATEGORIES, SHEET_ORGANISATIONS } from "./sheet-lists.ts"

export interface Worksheet {
  name: string
  rows: string[][]
}

export interface Listing {
  sheet: string
  meta: RoadmapMeta
}

/** A sheet problem, shown in the sync log and the workflow run summary. */
export interface SheetWarning {
  sheet: string
  /** Spreadsheet row number, when the problem is in one row. */
  row?: number | undefined
  message: string
}

// Missing required columns fail the sync; missing optional ones only warn.
// `welsh` columns may also have a "<Column> (cy)" column.
const LIST_COLUMNS = {
  required: ["Sheet"],
  optional: [
    "Enabled",
    "Title",
    "Category",
    "Family",
    "Status label",
    "Last updated",
    "Colour",
    "Vision",
    "Service description",
    "Product Lead",
  ],
  welsh: ["Title", "Family", "Status label", "Vision", "Service description"],
}

const CARD_COLUMNS = {
  required: ["Title", "Horizon"],
  optional: [
    "Description",
    "Outcome",
    "Phase",
    "Labels",
    "Organisations",
    "Details",
  ],
  welsh: ["Title", "Description", "Outcome", "Phase", "Labels", "Details"],
}

type Columns = typeof CARD_COLUMNS

// Column and value matching ignores case, accents, spaces and punctuation.
const key = (value = "") => fold(value).replace(/[^a-z0-9]/g, "")

// Values accepted in a card's "Horizon" column, so "Recently delivered" matches
// 'recently-delivered'.
const PLACEMENTS = new Map<string, Placement>(
  PLACEMENT_IDS.map((placement) => [key(placement), placement]),
)

// Values accepted in the list's "Category" column, so " gp & community
// services" matches "GP & Community Services".
const CATEGORIES = new Map<string, CategoryRef>(
  SHEET_CATEGORIES.map((category) => [key(category.name.en), category]),
)

// Values accepted in a card's "Organisations" column, so " cavuhb" matches
// "CAVUHB".
const ORGANISATIONS = new Map<string, OrganisationRef>(
  SHEET_ORGANISATIONS.map(({ sheetValue, organisation }) => [
    key(sheetValue),
    organisation,
  ]),
)

export const slugify = (value: string) =>
  fold(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")

const collected: SheetWarning[] = []

/** Returns and clears the warnings collected so far. */
export const takeWarnings = () => collected.splice(0)

export const formatWarning = ({ sheet, row, message }: SheetWarning) =>
  `Warning: ${sheet}${row ? `, row ${String(row)}` : ""}: ${message}`

// Sheet text can contain newlines; one line per warning stops a line starting
// with "::" being run as a GitHub Actions workflow command.
const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, " ")

function warn(sheet: string, message: string, row?: number) {
  const warning = { sheet: oneLine(sheet), row, message: oneLine(message) }
  collected.push(warning)
  console.warn(formatWarning(warning))
}

// Welsh is optional: "Title (cy)" holds the Welsh for "Title", and a missing
// column or blank cell falls back to English. The ":" can't come from key().
const welshKey = (column: string) => `${key(column)}:cy`

// Matches "Title (cy)", "Title(CY)", "Title - Cymraeg", "Title (Welsh)" etc.
const WELSH_HEADER = /^(.+?)[\s([\-_]+(?:cy|cym|cymraeg|welsh)[\s)\]]*$/i

// Welsh usually runs about as long as English, or up to a third longer, so a
// gap of more than 2x in words suggests a missing or misplaced translation.
// Short text is only checked for being untranslated or a placeholder.
const TRANSLATION_CHECK = {
  minWordsToCompare: 8,
  minLengthRatio: 0.5,
  minWordsIfSame: 3,
}

const PLACEHOLDER = /^(?:todo|tbc|tbd|x+|\?+|n\/?a)$/i

const countWords = (text: string) =>
  text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length

const sameText = (a: string, b: string) =>
  a.toLowerCase().replace(/\s+/g, " ") === b.toLowerCase().replace(/\s+/g, " ")

// Names such as "NHS App" are the same in both languages, so short text is exempt.
const isUntranslated = (en: string, cy: string) =>
  countWords(en) >= TRANSLATION_CHECK.minWordsIfSame && sameText(en, cy)

/** Describes a likely translation mistake, or returns undefined. */
export function checkTranslation(en: string, cy: string): string | undefined {
  if (!cy) return undefined
  if (!en) return "has Welsh but no English, so the Welsh is not shown"
  if (PLACEHOLDER.test(cy)) return `Welsh "${cy}" looks like a placeholder`
  if (isUntranslated(en, cy)) {
    return "Welsh is the same as the English; translate it or leave the Welsh blank"
  }
  const enWords = countWords(en)
  const cyWords = countWords(cy)
  const longer = Math.max(enWords, cyWords)
  if (longer < TRANSLATION_CHECK.minWordsToCompare) return undefined
  if (Math.min(enWords, cyWords) / longer >= TRANSLATION_CHECK.minLengthRatio) {
    return undefined
  }
  return `Welsh has ${String(cyWords)} word(s) but English has ${String(enWords)}; check the translation`
}

type Row = Record<string, string>

/** Where a value comes from, for warnings. */
interface RowContext {
  sheet: string
  line: number
  label: string
  cells: Row
}

/**
 * Reads a column and its optional Welsh column, warning about likely mistakes.
 * Welsh with no English is dropped, as it would never be shown.
 */
function readText(ctx: RowContext, column: string, fallback = ""): Localised {
  const en = ctx.cells[key(column)] || fallback
  const cy = ctx.cells[welshKey(column)] ?? ""
  const problem = checkTranslation(en, cy)
  if (problem)
    warn(ctx.sheet, `${column} of "${ctx.label}": ${problem}`, ctx.line)
  return { en, cy: en ? cy : "" }
}

export const hasColumn = (sheet: Worksheet, name: string) =>
  (sheet.rows[0] ?? []).some((cell) => key(cell) === key(name))

function checkColumns(sheet: Worksheet, columns: Columns) {
  const missing = (names: string[]) =>
    names.filter((name) => !hasColumn(sheet, name))
  const required = missing(columns.required)
  if (required.length > 0) {
    throw new Error(
      `Tab "${sheet.name}" is missing required column(s): ${required.join(", ")}`,
    )
  }
  for (const name of missing(columns.optional)) {
    warn(sheet.name, `Missing column "${name}"; its values will be blank`)
  }
}

/**
 * Maps each header cell to a column key, or undefined if it is ignored: a
 * repeat of an earlier column, or Welsh for a column that has no Welsh.
 */
function readHeader(
  sheet: Worksheet,
  columns: Columns,
): (string | undefined)[] {
  const translatable = new Set(columns.welsh.map((name) => key(name)))
  const seen = new Map<string, string>()
  return (sheet.rows[0] ?? []).map((cell) => {
    const base = WELSH_HEADER.exec(cell.trim())?.[1]
    let column = key(cell)
    if (base !== undefined) {
      if (!translatable.has(key(base))) {
        warn(
          sheet.name,
          `Column "${cell}" looks like Welsh, but "${base}" can't have a Welsh version; ignored`,
        )
        return undefined
      }
      column = welshKey(base)
    }
    if (!column) return undefined
    const earlier = seen.get(column)
    if (earlier !== undefined) {
      warn(
        sheet.name,
        `Columns "${earlier}" and "${cell}" are the same column; only "${earlier}" is used`,
      )
      return undefined
    }
    seen.set(column, cell)
    return column
  })
}

/** Row 1 is the header; returns the other rows keyed by column key. */
function readTable(
  sheet: Worksheet,
  columns: Columns,
): { line: number; cells: Row }[] {
  const header = readHeader(sheet, columns)
  return sheet.rows
    .slice(1)
    .map((cells, index) => ({
      line: index + 2,
      cells: Object.fromEntries(
        header.flatMap((column, i) =>
          column ? [[column, cells[i]?.trim() ?? ""]] : [],
        ),
      ),
    }))
    .filter(({ cells }) => Object.values(cells).some(Boolean))
}

/** Accepts YYYY-MM-DD or UK DD/MM/YYYY; invalid dates warn and are blanked. */
export function toIsoDate(sheet: string, value: string, row?: number): string {
  if (!value) return ""
  const match =
    /^(?<year>\d{4})-(?<month>\d{1,2})-(?<day>\d{1,2})$/.exec(value) ??
    /^(?<day>\d{1,2})\/(?<month>\d{1,2})\/(?<year>\d{4})$/.exec(value)
  const { year, month, day } = match?.groups ?? {}
  if (year && month && day) {
    const date = new Date(Date.UTC(+year, +month - 1, +day))
    if (
      date.getUTCFullYear() === +year &&
      date.getUTCMonth() === +month - 1 &&
      date.getUTCDate() === +day
    ) {
      return date.toISOString().slice(0, 10)
    }
  }
  warn(
    sheet,
    `Date "${value}" is not a real date like 2026-10-01 or 01/10/2026`,
    row,
  )
  return ""
}

/** Only allow plain hex colours so sheet content can't inject CSS. */
function safeColour(sheet: string, value: string, row: number): string {
  if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(value)) return value
  if (value) {
    warn(sheet, `Colour "${value}" is not a hex colour like #325083`, row)
  }
  return DEFAULT_COLOUR
}

/**
 * Pairs English and Welsh list entries by position; a blank Welsh entry falls
 * back to English. If the counts differ the Welsh can't be matched up, so it
 * is ignored with a warning.
 */
function pairLists(
  ctx: RowContext,
  column: string,
  en: string[],
  cy: string[],
): Localised[] {
  if (cy.length > 0 && cy.length !== en.length) {
    warn(
      ctx.sheet,
      `${column} of "${ctx.label}" has ${String(en.length)} English and ${String(cy.length)} Welsh entries, so the Welsh is ignored. English: ${en.join(" | ")}. Welsh: ${cy.join(" | ")}`,
      ctx.line,
    )
    cy = []
  }
  return en.map((text, index) => ({ en: text, cy: cy[index] ?? "" }))
}

// Blank entries keep their place so they line up with the other language;
// only trailing blanks (such as a trailing comma) are dropped.
function splitEntries(text: string, separator: RegExp): string[] {
  const entries = text.split(separator).map((entry) => entry.trim())
  while (entries.at(-1) === "") entries.pop()
  return entries
}

// A Welsh entry of just "-" means "use the English here".
const orBlank = (text: string) => (/^-*$/.test(text) ? "" : text)

/**
 * Strips nesting dashes from a Welsh line: any dashes followed by a space, or
 * up to as many as the English line has, so "-5 gradd" keeps its dash.
 */
const stripWelshDashes = (line: string, level: number) =>
  orBlank(
    /^-+\s/.test(line)
      ? line.replace(/^-+\s+/, "")
      : line.slice(Math.min(level, levelOf(line))),
  )

/**
 * One outline line per text line; leading "-" characters nest a line. Welsh lines
 * take their nesting from the English line in the same position, as the editor
 * reads them (ADR-011, _STY-151 amendment_), and are the Welsh outline only when
 * they translate every English line; otherwise the English outline is shown whole.
 */
function parseDetails(ctx: RowContext): Outlines | undefined {
  const { en, cy } = readText(ctx, "Details")
  const lines = splitEntries(en, /\r?\n/)
  const levels = lines.map(levelOf)
  const texts = pairLists(
    ctx,
    "Details",
    lines.map((line) => line.replace(/^-+\s*/, "")),
    splitEntries(cy, /\r?\n/).map((line, index) =>
      stripWelshDashes(line, levels[index] ?? 0),
    ),
  )
  if (!isUntranslated(en, cy)) {
    texts.forEach((text, index) => {
      if (isUntranslated(text.en, text.cy)) {
        warn(
          ctx.sheet,
          `Details line ${String(index + 1)} of "${ctx.label}": Welsh is the same as the English`,
          ctx.line,
        )
      }
    })
  }
  const kept = texts.flatMap((text, index) =>
    text.en ? [{ text, level: levels[index] ?? 0 }] : [],
  )
  if (kept.length === 0) return undefined
  const settled = settleLevels(kept.map((line) => line.level))
  const outline = (lang: "en" | "cy") =>
    kept.map((line, index) => ({
      text: line.text[lang],
      level: settled[index] ?? 0,
    }))
  const welsh = kept.filter((line) => line.text.cy).length
  if (welsh > 0 && welsh < kept.length) {
    warn(
      ctx.sheet,
      `Details of "${ctx.label}": Welsh is missing for some lines, so the English is shown`,
      ctx.line,
    )
  }
  return { en: outline("en"), cy: welsh === kept.length ? outline("cy") : [] }
}

function parseTags(ctx: RowContext): Localised[] | undefined {
  const { en, cy } = readText(ctx, "Labels")
  const seen = new Set<string>()
  const tags = pairLists(
    ctx,
    "Labels",
    splitEntries(en, /[,\n]/),
    splitEntries(cy, /[,\n]/).map(orBlank),
  ).filter((label) => {
    if (!label.en || seen.has(label.en)) return false
    seen.add(label.en)
    return true
  })
  return tags.length > 0 ? tags : undefined
}

/**
 * Reads the comma-separated organisations, giving each one's key in
 * SHEET_ORGANISATIONS' order. Values that aren't dropdown options are left out with a
 * warning.
 */
function parseOrganisations(ctx: RowContext): string[] | undefined {
  // Read directly, not with readText(), as Organisations has no Welsh column.
  const found = new Set<OrganisationRef>()
  for (const value of splitEntries(ctx.cells.organisations ?? "", /[,\n]/)) {
    if (!value) continue
    const organisation = ORGANISATIONS.get(key(value))
    if (organisation) {
      found.add(organisation)
      continue
    }
    const allowed = SHEET_ORGANISATIONS.map(
      ({ sheetValue }) => `"${sheetValue}"`,
    )
    warn(
      ctx.sheet,
      `Organisation "${value}" for "${ctx.label}" is not one of ${allowed.join(", ")}; left out`,
      ctx.line,
    )
  }
  const keys = SHEET_ORGANISATIONS.filter(({ organisation }) =>
    found.has(organisation),
  ).map(({ organisation }) => organisation.key)
  return keys.length > 0 ? keys : undefined
}

function toItem(ctx: RowContext): RoadmapItem {
  const outcome = readText(ctx, "Outcome")
  const phase = readText(ctx, "Phase")
  return {
    title: readText(ctx, "Title"),
    description: readText(ctx, "Description"),
    outcome: outcome.en ? outcome : undefined,
    phase: phase.en ? phase : undefined,
    tags: parseTags(ctx),
    details: parseDetails(ctx),
    organisations: parseOrganisations(ctx),
  }
}

/**
 * Matches a Category ignoring case, spaces and punctuation. Blank, or a value
 * that isn't one of the dropdown options (with a warning), returns null, which
 * shows the roadmap under "Other roadmaps".
 */
function parseCategory(ctx: RowContext): CategoryRef | null {
  // Read directly, not with readText(), as Category has no Welsh column.
  const value = ctx.cells.category ?? ""
  if (!value) return null
  const category = CATEGORIES.get(key(value))
  if (category) return category
  const allowed = SHEET_CATEGORIES.map((c) => `"${c.name.en}"`)
  warn(
    ctx.sheet,
    `Category "${value}" for "${ctx.label}" is not one of ${allowed.join(", ")}; shown under "Other roadmaps"`,
    ctx.line,
  )
  return null
}

/** Only an exact "Yes" publishes a roadmap; anything else leaves it out. */
function isEnabled(sheet: string, { line, cells }: ListRow): boolean {
  const value = cells.enabled ?? ""
  if (value === "Yes") return true
  if (value && value !== "No") {
    warn(
      sheet,
      `Enabled "${value}" for "${String(cells.sheet)}" is not exactly "Yes"; not published`,
      line,
    )
  }
  return false
}

type ListRow = ReturnType<typeof readTable>[number]

/** A row of the first tab that names its roadmap's tab. */
type NamedListRow = ListRow & { cells: { sheet: string } }

/**
 * Reads the first tab: one roadmap per row, settings as columns. Rows that
 * are not enabled are left out unless `includeDisabled` is set (local dev).
 */
export function parseRoadmapList(
  sheet: Worksheet,
  { includeDisabled = false } = {},
): Listing[] {
  checkColumns(sheet, LIST_COLUMNS)
  return readTable(sheet, LIST_COLUMNS)
    .filter(
      (row): row is NamedListRow =>
        !!row.cells.sheet && (includeDisabled || isEnabled(sheet.name, row)),
    )
    .map(({ line, cells }) => {
      const ctx = { sheet: sheet.name, line, label: cells.sheet, cells }
      return {
        sheet: cells.sheet,
        meta: {
          title: readText(ctx, "Title", cells.sheet),
          category: parseCategory(ctx),
          family: readText(ctx, "Family"),
          statusLabel: readText(ctx, "Status label"),
          lastUpdated: toIsoDate(sheet.name, cells.lastupdated ?? "", line),
          colour: safeColour(sheet.name, cells.colour ?? "", line),
          vision: readText(ctx, "Vision"),
          serviceDescription: readText(ctx, "Service description"),
          productLead: cells.productlead ?? "",
        },
      }
    })
}

/** Reads a roadmap tab: one card per row. */
export function parseRoadmap(listing: Listing, sheet: Worksheet): Roadmap {
  checkColumns(sheet, CARD_COLUMNS)
  const slug = slugify(listing.sheet)
  if (!slug) {
    throw new Error(
      `Tab "${listing.sheet}" has no letters or digits to use in its URL; rename the tab.`,
    )
  }
  const items = Object.fromEntries(
    PLACEMENT_IDS.map((placement) => [placement, []]),
  ) as unknown as Roadmap["items"]

  for (const { line, cells } of readTable(sheet, CARD_COLUMNS)) {
    if (!cells.title) {
      warn(sheet.name, "A row has no Title; skipped", line)
      continue
    }
    const placement = PLACEMENTS.get(key(cells.horizon))
    if (!placement) {
      warn(
        sheet.name,
        `"${cells.title}" has unknown Horizon "${cells.horizon ?? ""}"; skipped`,
        line,
      )
      continue
    }
    items[placement].push(
      toItem({ sheet: sheet.name, line, label: cells.title, cells }),
    )
  }

  const used = new Set(
    PLACEMENT_IDS.flatMap((placement) =>
      items[placement].flatMap((item) => item.organisations ?? []),
    ),
  )
  return {
    slug,
    sheetName: listing.sheet,
    meta: listing.meta,
    organisations: SHEET_ORGANISATIONS.map(
      ({ organisation }) => organisation,
    ).filter((org) => used.has(org.key)),
    items,
  }
}
