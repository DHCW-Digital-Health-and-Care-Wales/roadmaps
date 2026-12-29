import {
  zItemHistoryResponse,
  zProductDetailsHistoryResponse,
  zRoadmapSnapshotDetailResponse,
  zRoadmapSnapshotsResponse,
  type RoadmapItemResponse,
  type RoadmapResponse,
  type RoadmapSnapshotsResponse,
} from "@roadmaps/api-types"

import { MINUTE, readRefusal } from "./http"
import {
  CARYS,
  DEFAULT_PUBLISHED_AT,
  DHCW_ORGANISATIONS,
  GARETH,
  NHS_WALES_APP,
  NHS_WALES_APP_DRAFT_SNAPSHOT,
  NHS_WALES_APP_EARLIER_SNAPSHOT,
  NHS_WALES_APP_ITEMS,
  NHS_WALES_APP_PUBLISHED_ITEMS,
  NHS_WALES_APP_PUBLISHED_SNAPSHOT,
  NHS_WALES_APP_UNREADABLE_SNAPSHOT,
} from "./seed"

type SnapshotRow = RoadmapSnapshotsResponse["snapshots"][number]

const EXTRA_SNAPSHOT_BASE_MS = Date.parse("2026-11-10T10:00:00Z")
const TWO_DAYS_MS = 2 * 24 * 60 * MINUTE
const PUBLISH_REVISION_STEP = 10

const EXTRA_SNAPSHOT_AUTHORS = [
  { kind: "person" as const, displayName: CARYS.displayName },
  { kind: "person" as const, displayName: GARETH.displayName },
  { kind: "system" as const, displayName: null },
  // An address in place of a name has nowhere to wrap.
  {
    kind: "person" as const,
    displayName: "bethan.llewellyn-richards@gofal-iechyd-digidol.example.com",
  },
  { kind: "platform_job" as const, displayName: null },
] as const

const ORGANISATIONS_BY_ID = new Map<
  string,
  (typeof DHCW_ORGANISATIONS)[number]
>(DHCW_ORGANISATIONS.map((org) => [org.id, org]))

export interface SnapshotsQuery {
  readonly limit: number
  readonly beforeRevision: number | undefined
  readonly publishedOnly: boolean
}

/**
 * Validates `limit`, `beforeRevision` and `publishedOnly` on `GET …/snapshots`,
 * recording a violation and returning `null` on invalid query parameters.
 */
export function parseSnapshotsQuery(
  url: string,
  violations: string[],
): SnapshotsQuery | null {
  const search = new URL(url).searchParams
  const rawLimit = search.get("limit")
  const limit = rawLimit === null ? 10 : Number(rawLimit)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    violations.push(`invalid snapshots limit: ${String(rawLimit)}`)
    return null
  }
  const rawBefore = search.get("beforeRevision")
  let beforeRevision: number | undefined
  if (rawBefore !== null) {
    const parsed = Number(rawBefore)
    if (!Number.isInteger(parsed) || parsed < 1) {
      violations.push(`invalid snapshots beforeRevision: ${rawBefore}`)
      return null
    }
    beforeRevision = parsed
  }
  const rawPublishedOnly = search.get("publishedOnly")
  if (
    rawPublishedOnly !== null &&
    rawPublishedOnly !== "true" &&
    rawPublishedOnly !== "false"
  ) {
    violations.push(`invalid snapshots publishedOnly: ${rawPublishedOnly}`)
    return null
  }
  return { limit, beforeRevision, publishedOnly: rawPublishedOnly === "true" }
}

function singleSnapshotRow(roadmap: RoadmapResponse): SnapshotRow {
  return {
    id: roadmap.latestSnapshot.id,
    revision: roadmap.latestSnapshot.revision,
    kind: "create",
    createdAt: "2026-12-01T10:15:00Z",
    author: { kind: "person", displayName: CARYS.displayName },
    note: "Initial draft roadmap",
    isPublished: roadmap.publication?.snapshotId === roadmap.latestSnapshot.id,
    isLatestDraft: true,
    lastPublishedAt: roadmap.publication?.publishedAt ?? null,
  }
}

function extraSnapshotRow(offset: number, index: number): SnapshotRow {
  const revision = offset - index
  const createdAt = new Date(
    EXTRA_SNAPSHOT_BASE_MS - index * TWO_DAYS_MS,
  ).toISOString()
  const author =
    EXTRA_SNAPSHOT_AUTHORS[index % EXTRA_SNAPSHOT_AUTHORS.length] ??
    EXTRA_SNAPSHOT_AUTHORS[0]
  return {
    id: `c0ffee00-0000-4000-8000-${String(800 + revision).padStart(12, "0")}`,
    revision,
    kind: revision === 1 ? "create" : "save",
    createdAt,
    author,
    note:
      index % 2 === 0 ? `Routine roadmap checkpoint ${String(revision)}` : null,
    isPublished: false,
    isLatestDraft: false,
    lastPublishedAt: index % 3 === 0 ? createdAt : null,
  }
}

function nhsWalesAppSnapshotRows(
  roadmap: RoadmapResponse,
  extraSnapshots: number,
): SnapshotRow[] {
  const hasDraftAhead =
    roadmap.latestSnapshot.id === NHS_WALES_APP_DRAFT_SNAPSHOT
  const rows: SnapshotRow[] = []
  if (hasDraftAhead) {
    rows.push({
      id: NHS_WALES_APP_DRAFT_SNAPSHOT,
      revision: extraSnapshots + 6,
      kind: "save",
      createdAt: "2026-12-14T09:35:00Z",
      author: { kind: "person", displayName: CARYS.displayName },
      note: "Updated appointment reminder wording for winter",
      isPublished: false,
      isLatestDraft: true,
      lastPublishedAt: null,
    })
  }
  rows.push(
    {
      id: NHS_WALES_APP_PUBLISHED_SNAPSHOT,
      revision: extraSnapshots + 4,
      kind: "save",
      createdAt: hasDraftAhead
        ? "2026-12-10T09:00:00Z"
        : "2026-12-14T09:35:00Z",
      author: { kind: "person", displayName: CARYS.displayName },
      note: hasDraftAhead
        ? "Agreed at December programme board"
        : "Updated appointment reminder wording for winter",
      isPublished:
        roadmap.publication?.snapshotId === NHS_WALES_APP_PUBLISHED_SNAPSHOT,
      isLatestDraft: !hasDraftAhead,
      lastPublishedAt: roadmap.publication?.publishedAt ?? DEFAULT_PUBLISHED_AT,
    },
    {
      id: NHS_WALES_APP_EARLIER_SNAPSHOT,
      revision: extraSnapshots + 2,
      kind: "save",
      createdAt: "2026-11-18T14:20:00Z",
      author: { kind: "person", displayName: GARETH.displayName },
      note: "Added autumn prescription tracking items",
      isPublished:
        roadmap.publication?.snapshotId === NHS_WALES_APP_EARLIER_SNAPSHOT,
      isLatestDraft: false,
      lastPublishedAt: "2026-11-18T14:25:00Z",
    },
  )
  for (let index = 0; index < extraSnapshots; index += 1) {
    rows.push(extraSnapshotRow(extraSnapshots, index))
  }
  return rows
}

/**
 * Read-only snapshot metadata rows for `roadmap` (newest save first), shared between
 * `GET …/snapshots` (`STY-188`) and `GET …/snapshots/{snapshotId}` (`STY-229`).
 */
function snapshotRowsFor(
  roadmap: RoadmapResponse,
  extraSnapshots: number,
): readonly SnapshotRow[] {
  return roadmap.id === NHS_WALES_APP
    ? nhsWalesAppSnapshotRows(roadmap, extraSnapshots)
    : [singleSnapshotRow(roadmap)]
}

function paginateSnapshots<T>(
  entries: readonly T[],
  cursorOf: (entry: T) => number,
  limit: number,
  beforeRevision: number | undefined,
): { items: T[]; nextBeforeRevision: number | null } {
  const matching =
    beforeRevision !== undefined
      ? entries.filter((entry) => cursorOf(entry) < beforeRevision)
      : entries
  const items = matching.slice(0, limit)
  const last = items[items.length - 1]
  return {
    items,
    nextBeforeRevision:
      matching.length > limit && last !== undefined ? cursorOf(last) : null,
  }
}

/**
 * STY-223 D1: `publishedOnly` pages on descending publish change-set revisions ordered
 * by most recent publication, kept distinct from each snapshot's own revision.
 */
function publishedSnapshotEntries(rows: readonly SnapshotRow[]) {
  return rows
    .filter((row) => row.lastPublishedAt !== null)
    .sort((a, b) => {
      const byPublished = (b.lastPublishedAt ?? "").localeCompare(
        a.lastPublishedAt ?? "",
      )
      return byPublished !== 0 ? byPublished : b.revision - a.revision
    })
    .map((row, index, list) => ({
      row,
      publishRevision: (list.length - index) * PUBLISH_REVISION_STEP + 1,
    }))
}

/**
 * Paginated snapshot list stub (`GET …/snapshots`, STY-223, STY-188): serves
 * schema-validated `All versions` and `Published versions` (`publishedOnly=true`)
 * pages with `beforeRevision` keyset pagination. Read-only: zero writes.
 */
export function listRoadmapSnapshots(
  roadmaps: readonly RoadmapResponse[],
  extraSnapshots: number,
  roadmapId: string,
  { limit, beforeRevision, publishedOnly }: SnapshotsQuery,
): unknown {
  const roadmap = roadmaps.find(({ id }) => id === roadmapId)
  if (!roadmap) return null
  const rows = snapshotRowsFor(roadmap, extraSnapshots)
  if (publishedOnly) {
    const { items, nextBeforeRevision } = paginateSnapshots(
      publishedSnapshotEntries(rows),
      (entry) => entry.publishRevision,
      limit,
      beforeRevision,
    )
    return zRoadmapSnapshotsResponse.parse({
      snapshots: items.map((entry) => entry.row),
      nextBeforeRevision,
    })
  }
  const { items, nextBeforeRevision } = paginateSnapshots(
    rows,
    (row) => row.revision,
    limit,
    beforeRevision,
  )
  return zRoadmapSnapshotsResponse.parse({
    snapshots: items,
    nextBeforeRevision,
  })
}

/** An item as a saved version holds it, its organisations whole. */
const asSaved = ({ organisationIds, ...item }: RoadmapItemResponse) => ({
  ...item,
  organisations: organisationIds.flatMap(
    (id) => ORGANISATIONS_BY_ID.get(id) ?? [],
  ),
})

/** The `entries` that aren't in `from`, by ID. */
const missingFrom = <Entry extends { id: string }>(
  entries: readonly Entry[],
  from: readonly Entry[],
) => entries.filter(({ id }) => !from.some((other) => other.id === id))

const ITEM_TEXTS = [
  "title",
  "phase",
  "description",
  "expectedOutcome",
  "details",
] as const

/** What the shared draft changed of `after`, an item of the published version, `before`. */
function draftChange(
  before: RoadmapItemResponse | undefined,
  after: RoadmapItemResponse,
): object | null {
  // The seed uses an unchanged item's own object in both versions.
  if (before === after) return null
  const item = asSaved(after)
  if (before === undefined) return { kind: "added", item }
  const was = asSaved(before)
  return {
    kind: "edited",
    placement:
      was.placement === item.placement
        ? null
        : { before: was.placement, after: item.placement },
    texts: ITEM_TEXTS.flatMap((field) => {
      const hadWelsh = Boolean(was[field]?.cy ?? item[field]?.cy)
      return (["en", "cy"] as const).flatMap((language) => {
        const texts = {
          before: was[field]?.[language] ?? null,
          after: item[field]?.[language] ?? null,
        }
        return texts.before === texts.after
          ? []
          : [{ field, language, hadWelsh, ...texts }]
      })
    }),
    tags: {
      removed: missingFrom(was.tags, item.tags),
      added: missingFrom(item.tags, was.tags),
    },
    organisations: {
      removed: missingFrom(was.organisations, item.organisations),
      added: missingFrom(item.organisations, was.organisations),
    },
  }
}

/** The saves in a history that `changeIn` gives a change for, a page at a time. */
function historyPage(
  rows: readonly SnapshotRow[],
  changeIn: (row: SnapshotRow) => object | null,
  { limit, beforeRevision }: SnapshotsQuery,
) {
  const { items, nextBeforeRevision } = paginateSnapshots(
    rows.flatMap((snapshot) => {
      const change = changeIn(snapshot)
      return change ? [{ snapshot, change }] : []
    }),
    ({ snapshot }) => snapshot.revision,
    limit,
    beforeRevision,
  )
  return { saves: items, nextBeforeRevision }
}

const NOTHING_CHANGED = {
  placement: null,
  texts: [],
  tags: { removed: [], added: [] },
  organisations: { removed: [], added: [] },
}

/**
 * Item history stub (`GET …/items/{itemId}/history`, STY-281, STY-282) of an item the
 * shared draft holds: what the draft changed of it, nothing in the published version, a
 * move before that, then a phase in each of the `extraSnapshots` to the one that added it.
 */
export function readItemHistory(
  roadmaps: readonly RoadmapResponse[],
  extraSnapshots: number,
  roadmapId: string,
  itemId: string,
  query: SnapshotsQuery,
): unknown {
  const roadmap = roadmaps.find(({ id }) => id === roadmapId)
  const item = NHS_WALES_APP_ITEMS.find(({ id }) => id === itemId)
  if (roadmap?.id !== NHS_WALES_APP || !item) return null
  const published = NHS_WALES_APP_PUBLISHED_ITEMS.find(
    ({ id }) => id === itemId,
  )
  const rows = snapshotRowsFor(roadmap, extraSnapshots)
  const changeIn = (row: SnapshotRow): object | null => {
    if (row.id === NHS_WALES_APP_DRAFT_SNAPSHOT)
      return draftChange(published, item)
    if (row.id === NHS_WALES_APP_PUBLISHED_SNAPSHOT || !published) return null
    if (row === rows.at(-1)) {
      return {
        kind: "added",
        item: { ...asSaved(published), placement: "next" },
      }
    }
    return row.id === NHS_WALES_APP_EARLIER_SNAPSHOT
      ? {
          kind: "edited",
          ...NOTHING_CHANGED,
          placement: { before: "next", after: published.placement },
        }
      : {
          kind: "edited",
          ...NOTHING_CHANGED,
          texts: [
            {
              field: "phase",
              language: "en",
              hadWelsh: false,
              before: `Trial ${String(row.revision - 1)}`,
              after: `Trial ${String(row.revision)}`,
            },
          ],
        }
  }
  return zItemHistoryResponse.parse(historyPage(rows, changeIn, query))
}

/** What the vision was before the shared draft changed it. */
const PUBLISHED_VISION = {
  en: "Everyone in Wales can manage their health.",
  cy: "Gall pawb yng Nghymru reoli eu hiechyd.",
}

/**
 * Product details history stub (`GET …/product-details/history`, STY-288, STY-289): the
 * draft's new vision, nothing in the published version, a family and product lead before
 * that, then a status in each of the `extraSnapshots` to the one that created the roadmap.
 */
export function readProductDetailsHistory(
  roadmaps: readonly RoadmapResponse[],
  extraSnapshots: number,
  roadmapId: string,
  query: SnapshotsQuery,
): unknown {
  const roadmap = roadmaps.find(({ id }) => id === roadmapId)
  if (roadmap?.id !== NHS_WALES_APP) return null
  const { title, family, category, statusLabel, productLead } = roadmap
  const { vision, serviceDescription } = roadmap
  const rows = snapshotRowsFor(roadmap, extraSnapshots)
  const nothing = { texts: [], family: null, category: null, productLead: null }
  const changeIn = (row: SnapshotRow): object | null => {
    if (row === rows.at(-1)) {
      return {
        kind: "created",
        details: {
          ...{ title, category, statusLabel, serviceDescription },
          ...{ family: null, productLead: null, vision: PUBLISHED_VISION },
        },
      }
    }
    switch (row.id) {
      case NHS_WALES_APP_DRAFT_SNAPSHOT:
        return {
          kind: "edited",
          ...nothing,
          texts: (["en", "cy"] as const).map((language) => ({
            field: "vision",
            language,
            hadWelsh: true,
            before: PUBLISHED_VISION[language],
            after: vision?.[language] ?? null,
          })),
        }
      case NHS_WALES_APP_PUBLISHED_SNAPSHOT:
        return null
      case NHS_WALES_APP_EARLIER_SNAPSHOT:
        return {
          kind: "edited",
          ...nothing,
          family: { before: null, after: family },
          productLead: { before: GARETH.displayName, after: productLead },
        }
      default:
        return {
          kind: "edited",
          ...nothing,
          texts: [
            {
              field: "statusLabel",
              language: "en",
              hadWelsh: true,
              before: `Trial ${String(row.revision - 1)}`,
              after: `Trial ${String(row.revision)}`,
            },
          ],
        }
    }
  }
  return zProductDetailsHistoryResponse.parse(
    historyPage(rows, changeIn, query),
  )
}

/**
 * Single-snapshot read stub (`GET …/snapshots/{snapshotId}`, STY-184, STY-229): serves
 * schema-validated older, published, latest-draft, unreadable (`409`) and not-found
 * (`404`) responses for accessibility and screenshot runs. Read-only: zero writes.
 */
export function readRoadmapSnapshotDetail(
  roadmaps: readonly RoadmapResponse[],
  extraSnapshots: number,
  roadmapId: string,
  snapshotId: string,
): unknown {
  const roadmap = roadmaps.find(({ id }) => id === roadmapId)
  if (!roadmap) return null
  if (snapshotId === NHS_WALES_APP_UNREADABLE_SNAPSHOT) {
    return readRefusal(409, "roadmap.snapshot_unreadable")
  }
  const meta = snapshotRowsFor(roadmap, extraSnapshots).find(
    (row) => row.id === snapshotId,
  )
  if (!meta) return null

  // With the draft ahead, the published version is what it was before the draft's changes.
  const beforeDraft =
    snapshotId === NHS_WALES_APP_PUBLISHED_SNAPSHOT && !meta.isLatestDraft
  const nhsWalesAppItems = beforeDraft
    ? NHS_WALES_APP_PUBLISHED_ITEMS
    : NHS_WALES_APP_ITEMS
  const rawItems = roadmapId === NHS_WALES_APP ? nhsWalesAppItems : []
  const snapshotItems = rawItems.map(asSaved)

  return zRoadmapSnapshotDetailResponse.parse({
    ...meta,
    roadmap: {
      slug: roadmap.slug,
      shortName: roadmap.shortName,
      title: roadmap.title,
      statusLabel: roadmap.statusLabel,
      productLead: roadmap.productLead,
      lastUpdated:
        snapshotId === NHS_WALES_APP_EARLIER_SNAPSHOT
          ? "2026-11-18"
          : roadmap.lastUpdated,
      vision: beforeDraft ? PUBLISHED_VISION : roadmap.vision,
      serviceDescription: roadmap.serviceDescription,
      family: roadmap.family,
      category: roadmap.category,
    },
    items: snapshotItems,
  })
}
