import type { LocalisedText } from "./localised-text"
import type { Organisation } from "./organisation"
import type { RoadmapDraftStatus } from "./roadmap"
import type { RoadmapItem } from "./roadmap-item"

/** Which snapshot history filter is active in the history panel (`STY-188` D12, S7). */
export type SnapshotHistoryFilter = "all" | "published"

/** Number of snapshots requested per page in either history filter (`STY-188` D12). */
export const SNAPSHOT_HISTORY_PAGE_SIZE = 10

/** Display precision needed to disambiguate colliding local save times (`STY-188` D2, D12). */
export type SnapshotTimePrecision = "minute" | "second" | "millisecond"

/** Who authored a saved snapshot (STY-184 D5). */
type SnapshotAuthorKind = "person" | "platform_job" | "system"

/** Snapshot author metadata; never carries an email address or raw actor ref. */
export interface SnapshotAuthor {
  readonly kind: SnapshotAuthorKind
  readonly displayName: string | null
}

/** Why the snapshot was recorded (ADR-015, STY-184 D5). */
type SnapshotKind =
  | "create"
  | "import"
  | "save"
  | "discard"
  | "restore"
  | "retire"
  | "reinstate"
  | "migration"
  | "redaction"

/** Metadata for one stored roadmap snapshot (STY-184 D5, D8–D9, STY-229). */
export interface RoadmapSnapshotMetadata {
  readonly id: string
  readonly revision: number
  readonly kind: SnapshotKind
  /** ISO-8601 UTC timestamp of when this snapshot was saved. */
  readonly createdAt: string
  readonly author: SnapshotAuthor
  /** Optional free-text save note, kept in the language it was written in. */
  readonly note: string | null
  readonly isPublished: boolean
  readonly isLatestDraft: boolean
  /** ISO-8601 UTC timestamp of when this snapshot was most recently published, if ever. */
  readonly lastPublishedAt: string | null
}

/**
 * Saved roadmap fields captured inside one snapshot (STY-184 D6, D8). Family and
 * category carry current tenant list labels (including retired entries), while
 * `productLead` and `lastUpdated` belong to the saved content rather than current
 * access or publication state.
 */
export interface RoadmapSnapshotContent {
  readonly id: string
  readonly shortName: string
  readonly title: LocalisedText
  readonly statusLabel: LocalisedText | null
  readonly productLead: string | null
  /** A calendar date, `YYYY-MM-DD`, as saved in this snapshot. */
  readonly lastUpdated: string | null
  readonly vision: LocalisedText | null
  readonly serviceDescription: LocalisedText | null
  readonly family: LocalisedText | null
  readonly familyId: string | null
  /** Lower-case `#rrggbb`, decorative only; `null` for the interface's default. */
  readonly colour: string | null
  readonly category: LocalisedText | null
  readonly categoryId: string | null
}

/**
 * One saved roadmap snapshot with its metadata, saved roadmap details, ordered items
 * and the current tenant organisation labels (including retired entries) referenced by
 * those items (STY-184 D6–D8, STY-229 S2).
 */
export interface RoadmapSnapshotDetail extends RoadmapSnapshotMetadata {
  readonly roadmap: RoadmapSnapshotContent
  readonly items: readonly RoadmapItem[]
  readonly organisations: readonly Organisation[]
}

/**
 * Effective publication and draft status markers for one snapshot relative to the
 * roadmap's current state (STY-188 D6–D7, STY-229 D1).
 */
export interface EffectiveSnapshotStatus {
  readonly isPublished: boolean
  readonly isLatestDraft: boolean
  /** Active published snapshot ID when a different snapshot is currently published. */
  readonly otherPublishedSnapshotId: string | null
}

/**
 * Returns the roadmap's currently published snapshot ID when an active publication
 * exists and differs from `snapshotId`, otherwise `null`.
 */
export function otherPublishedSnapshotId(
  currentDraftStatus: RoadmapDraftStatus | undefined,
  snapshotId: string,
): string | null {
  const activePublishedId = currentDraftStatus?.publication?.snapshotId ?? null
  return activePublishedId !== null && activePublishedId !== snapshotId
    ? activePublishedId
    : null
}

/** Keyset-paginated slice of a roadmap's snapshot history (`STY-184` D4, D9–D10, `STY-188`). */
export interface RoadmapSnapshotsPage {
  readonly snapshots: readonly RoadmapSnapshotMetadata[]
  /**
   * Keyset cursor for the next older page, or `null` when no older snapshots remain.
   * In `"published"` filter mode this is a publish change-set revision, kept distinct
   * from each snapshot's own `revision` (`STY-223` D1).
   */
  readonly nextBeforeRevision: number | null
}

/** Reconciled row status markers and last-publication timestamp (`STY-188` S7, S8, D14). */
export interface ReconciledSnapshotRow {
  readonly isPublished: boolean
  readonly isLatestDraft: boolean
  readonly lastPublishedAt: string | null
}

/**
 * Reconciles one snapshot history row's markers and active publication timestamp
 * against a strictly fresher roadmap list read (`STY-188` S8, D14).
 */
export function reconcileSnapshotRow(
  snapshot: Pick<
    RoadmapSnapshotMetadata,
    "id" | "isPublished" | "isLatestDraft" | "lastPublishedAt"
  >,
  options: {
    readonly currentDraftStatus?: RoadmapDraftStatus | undefined
    readonly listUpdatedAt?: number | undefined
    readonly roadmapUpdatedAt?: number | undefined
  } = {},
): ReconciledSnapshotRow {
  const {
    currentDraftStatus,
    listUpdatedAt = 0,
    roadmapUpdatedAt = 0,
  } = options
  const preferList =
    currentDraftStatus !== undefined && roadmapUpdatedAt > listUpdatedAt
  const status = resolveSnapshotStatus(snapshot, {
    currentDraftStatus,
    snapshotUpdatedAt: listUpdatedAt,
    roadmapUpdatedAt,
  })
  const lastPublishedAt =
    preferList && status.isPublished && currentDraftStatus.publication !== null
      ? currentDraftStatus.publication.publishedAt
      : snapshot.lastPublishedAt
  return {
    isPublished: status.isPublished,
    isLatestDraft: status.isLatestDraft,
    lastPublishedAt,
  }
}

/**
 * Flattens loaded history pages in server order while deduplicating by snapshot ID
 * (keeping the first, newest occurrence if a concurrent republish shifts a snapshot
 * across page boundaries; `STY-188` S7, D14).
 */
export function flattenSnapshotPages(
  pages: readonly RoadmapSnapshotsPage[],
): readonly RoadmapSnapshotMetadata[] {
  const seen = new Set<string>()
  const rows: RoadmapSnapshotMetadata[] = []
  for (const page of pages) {
    for (const snapshot of page.snapshots) {
      if (seen.has(snapshot.id)) continue
      seen.add(snapshot.id)
      rows.push(snapshot)
    }
  }
  return rows
}

/**
 * Chooses the display time precision for each loaded snapshot so versions saved in
 * the same displayed local minute expand to seconds, and versions in the same local
 * second expand to milliseconds — never fabricating contiguous version numbers
 * (`STY-188` D2, D12).
 */
export function snapshotTimePrecisions(
  snapshots: readonly Pick<RoadmapSnapshotMetadata, "id" | "createdAt">[],
): ReadonlyMap<string, SnapshotTimePrecision> {
  const minuteCounts = new Map<string, number>()
  const secondCounts = new Map<string, number>()
  const parsed = new Map<
    string,
    { readonly minuteKey: string; readonly secondKey: string }
  >()

  for (const snapshot of snapshots) {
    const ms = Date.parse(snapshot.createdAt)
    if (!Number.isFinite(ms)) continue
    const moment = new Date(ms)
    const minuteKey = `${String(moment.getFullYear())}-${String(moment.getMonth())}-${String(moment.getDate())}-${String(moment.getHours())}-${String(moment.getMinutes())}`
    const secondKey = `${minuteKey}-${String(moment.getSeconds())}`
    parsed.set(snapshot.id, { minuteKey, secondKey })
    minuteCounts.set(minuteKey, (minuteCounts.get(minuteKey) ?? 0) + 1)
    secondCounts.set(secondKey, (secondCounts.get(secondKey) ?? 0) + 1)
  }

  const precisions = new Map<string, SnapshotTimePrecision>()
  for (const snapshot of snapshots) {
    const keys = parsed.get(snapshot.id)
    if (!keys) {
      precisions.set(snapshot.id, "minute")
      continue
    }
    if ((secondCounts.get(keys.secondKey) ?? 0) > 1) {
      precisions.set(snapshot.id, "millisecond")
    } else if ((minuteCounts.get(keys.minuteKey) ?? 0) > 1) {
      precisions.set(snapshot.id, "second")
    } else {
      precisions.set(snapshot.id, "minute")
    }
  }
  return precisions
}

/**
 * Resolves a loaded snapshot's status markers from its own read and, when strictly
 * fresher, the current roadmap list's `draftStatus`.
 */
export function resolveSnapshotStatus(
  snapshot: Pick<
    RoadmapSnapshotMetadata,
    "id" | "isPublished" | "isLatestDraft"
  >,
  options: {
    readonly currentDraftStatus?: RoadmapDraftStatus | undefined
    readonly snapshotUpdatedAt?: number | undefined
    readonly roadmapUpdatedAt?: number | undefined
  } = {},
): EffectiveSnapshotStatus {
  const {
    currentDraftStatus,
    snapshotUpdatedAt = 0,
    roadmapUpdatedAt = 0,
  } = options
  const preferList =
    currentDraftStatus !== undefined && roadmapUpdatedAt > snapshotUpdatedAt
  const isPublished = preferList
    ? currentDraftStatus.publication?.snapshotId === snapshot.id
    : snapshot.isPublished
  const isLatestDraft = preferList
    ? currentDraftStatus.latestSnapshotId === snapshot.id
    : snapshot.isLatestDraft
  return {
    isPublished,
    isLatestDraft,
    otherPublishedSnapshotId: isPublished
      ? null
      : otherPublishedSnapshotId(currentDraftStatus, snapshot.id),
  }
}
