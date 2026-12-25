/**
 * The backlog's index, derived from the records: a committed one repeats each record's
 * status on lines every delivery edits, so branches that share an epic conflict there.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { listRepositoryFiles, ROOT } from "../../build/markdown-helpers.ts"

/** The statuses in docs/backlog/_templates/status-lifecycle.md, by where the record sits. */
const LIVE_STATUSES = [
  "Needs triage",
  "Placeholder",
  "Needs grilling",
  "Proposed",
  "In progress",
  "Active",
]
const CLOSED_STATUSES = ["Done", "Won't fix", "Won't do", "Superseded"]
const STATUS_FIELD = new RegExp(
  `^- \\*\\*Status\\*\\*: (${[...LIVE_STATUSES, ...CLOSED_STATUSES].join("|")})(?![\\w'])`,
  "m",
)
const EPIC_FIELD = /^- \*\*Epic\*\*:\s+\[?(EPC-\d{3}|standalone)\b/m

/** A record's path within the live tree or `_archive/`: an epic is its folder's README. */
const RECORD_PLACE =
  /^(?:(?:(EPC-\d{3})-[^/]+\/)(?:README|(STY-\d{3})-[^/]+)|chores\/(CHO-\d{3})-[^/]+|defects\/(DEF-\d{3})-[^/]+|slices\/[^/]+)\.md$/
const NOT_A_RECORD =
  /^(?:README\.md|_templates\/.*|personas\/.*|EPC-[^/]+\/delivery-notes\.md)$/

/** The bootstrap stories, all Done: they came before the Status field and the ID's colon. */
const BOOTSTRAP_STORY = "docs/backlog/_archive/EPC-001-bootstrap/STY-"

export interface BacklogDocument {
  readonly path: string
  readonly markdown: string
}

export interface BacklogRecord {
  /** Undefined for a slice, which has no number. */
  readonly id: string | undefined
  readonly title: string
  readonly status: string
  readonly path: string
  readonly closed: boolean
  /** The epic a story, chore or defect belongs to. */
  readonly epic: string | undefined
}

export interface Backlog {
  readonly records: readonly BacklogRecord[]
  /** Why each document that cannot be listed cannot be. */
  readonly problems: readonly string[]
}

/** What a record's title follows, and its status. */
function readOpening(path: string, id: string | undefined, header: string) {
  if (path.startsWith(BOOTSTRAP_STORY)) {
    return { heading: `# ${id ?? ""} — `, status: "Done" }
  }
  return {
    heading: id ? `# ${id}: ` : "# ",
    status: STATUS_FIELD.exec(header)?.[1],
  }
}

/** A record; nothing, for a document that is not one; or why it cannot be listed. */
function readRecord({
  path,
  markdown,
}: BacklogDocument): BacklogRecord | string | undefined {
  const [, archive, place = ""] =
    /^docs\/backlog\/(_archive\/)?(.*)$/.exec(path) ?? []
  if (NOT_A_RECORD.test(place)) return undefined
  const found = RECORD_PLACE.exec(place)
  if (!found) return "its folder and file name match no type of record"
  const [, folderEpic, story, chore, defect] = found
  const id = story ?? chore ?? defect ?? folderEpic

  const header = markdown.split(/^## /m, 1)[0] ?? ""
  const { heading, status } = readOpening(path, id, header)
  const title = header.startsWith(heading)
    ? /.+/.exec(header.slice(heading.length))?.[0]
    : undefined
  if (!title) return `it does not start "${heading}<title>"`

  if (!status) return "its Status does not start with a known status"
  const closed = archive !== undefined
  if (CLOSED_STATUSES.includes(status) !== closed) {
    return `it is ${status}, so it belongs ${closed ? "in the live tree" : "in _archive/"}`
  }

  const epicField = EPIC_FIELD.exec(header)?.[1]
  if ((chore ?? defect) && !epicField) {
    return 'its Epic starts with neither an epic\'s ID nor "standalone"'
  }
  const epic = (chore ?? defect) ? epicField : story && folderEpic
  return {
    id,
    title,
    status,
    path,
    closed,
    epic: epic === "standalone" ? undefined : epic,
  }
}

/** The epic folder a path is in, whether live or archived. */
function epicFolder(path: string): string | undefined {
  return /EPC-\d{3}-[^/]+(?=\/)/.exec(path)?.[0]
}

/** Why a record's epic cannot be the one it names, if it cannot. */
function epicProblem(
  { path, epic, closed }: BacklogRecord,
  byId: ReadonlyMap<string, BacklogRecord>,
): string | undefined {
  if (!epic) return undefined
  const found = byId.get(epic)
  if (!found) return `${path}: no epic is ${epic}`
  const folder = epicFolder(found.path) ?? ""
  if ((epicFolder(path) ?? folder) !== folder) {
    return `${path}: the folder of ${epic} is ${folder}`
  }
  return found.closed && !closed
    ? `${path}: it is live, but its epic ${epic} is closed`
    : undefined
}

export function indexBacklog(documents: readonly BacklogDocument[]): Backlog {
  const records: BacklogRecord[] = []
  const problems: string[] = []
  const byId = new Map<string, BacklogRecord>()
  for (const document of documents) {
    const record = readRecord(document)
    if (typeof record === "string") problems.push(`${document.path}: ${record}`)
    else if (record) records.push(record)
  }
  for (const record of records) {
    const { id, path } = record
    if (!id) continue
    const taken = byId.get(id)
    if (taken) problems.push(`${path}: ${id} is already ${taken.path}`)
    byId.set(id, record)
  }
  problems.push(...records.flatMap((record) => epicProblem(record, byId) ?? []))
  return { records, problems }
}

/** The backlog in this checkout, uncommitted records included. */
export function readBacklog(): Backlog {
  return indexBacklog(
    listRepositoryFiles("docs/backlog/*.md").map((path) => ({
      path,
      markdown: readFileSync(join(ROOT, path), "utf8"),
    })),
  )
}

function line({ id, title, status, path }: BacklogRecord): string {
  return id ? `- ${id} ${status}: ${title}` : `- ${status}: ${title} (${path})`
}

function section(heading: string, records: readonly BacklogRecord[]): string {
  const lines = records.map((record) => line(record)).sort()
  return [heading, "", ...(lines.length > 0 ? lines : ["None."])].join("\n")
}

function epicSection(epic: BacklogRecord, records: readonly BacklogRecord[]) {
  return section(
    `## ${epic.id ?? ""} ${epic.status}: ${epic.title}`,
    records.filter((record) => record.epic === epic.id),
  )
}

/**
 * The live records as Markdown: under their live epics, then those with none, among them
 * any whose epic is missing or closed, then slices.
 */
export function listLive(records: readonly BacklogRecord[]): string {
  const live = records.filter((record) => !record.closed)
  const epics = live
    .filter((record) => record.id?.startsWith("EPC-"))
    .sort((a, b) => a.path.localeCompare(b.path))
  const epicIds = new Set(epics.map(({ id }) => id))
  return [
    ...epics.map((epic) => epicSection(epic, live)),
    section(
      "## No live epic",
      live.filter(({ id, epic }) => id && !epicIds.has(epic ?? id)),
    ),
    section(
      "## Slices",
      live.filter(({ id }) => !id),
    ),
  ].join("\n\n")
}

/** One epic's records, closed ones included; undefined when no epic has the ID. */
export function listEpic(
  records: readonly BacklogRecord[],
  id: string,
): string | undefined {
  const epic =
    id.startsWith("EPC-") && records.find((record) => record.id === id)
  return epic ? epicSection(epic, records) : undefined
}

/** The next free ID in each numbered series under `docs/`, given every path in use. */
export function nextIds(paths: readonly string[]): string[] {
  return ["EPC", "STY", "CHO", "DEF", "ADR", "IDA"].map((prefix) => {
    const used = paths.map((path) =>
      Number(new RegExp(`^docs/.*?/${prefix}-(\\d{3})-`).exec(path)?.[1] ?? 0),
    )
    return `${prefix}-${String(Math.max(0, ...used) + 1).padStart(3, "0")}`
  })
}
