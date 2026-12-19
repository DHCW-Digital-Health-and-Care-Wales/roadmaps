import type { LocalisedText } from "./localised-text"
import type { Organisation } from "./organisation"
import type { Roadmap, RoadmapDraftStatus } from "./roadmap"
import type { RoadmapItem } from "./roadmap-item"

/** Which snapshot history filter is active in the history panel (`STY-188` D12, S7). */
export type SnapshotHistoryFilter = "all" | "published"

/** Number of snapshots requested per page in either history filter (`STY-188` D12). */
export const SNAPSHOT_HISTORY_PAGE_SIZE = 10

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
 * Mutually exclusive presentation kind for a saved snapshot across both the read-only
 * banner heading and the history panel markers (`STY-250` D2, D3): an active
 * publication is always `"published"` (never `"latestDraft"`), an unpublished newest
 * save is `"latestDraft"`, and any older non-active snapshot is `"earlier"`.
 */
export function snapshotKind(
  status: Pick<EffectiveSnapshotStatus, "isPublished" | "isLatestDraft">,
): "published" | "latestDraft" | "earlier" {
  if (status.isPublished) return "published"
  if (status.isLatestDraft) return "latestDraft"
  return "earlier"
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

function isRoadmapFresher(
  currentDraftStatus: RoadmapDraftStatus | undefined,
  snapshotUpdatedAt: number,
  roadmapUpdatedAt: number,
): currentDraftStatus is RoadmapDraftStatus {
  return (
    currentDraftStatus !== undefined && roadmapUpdatedAt > snapshotUpdatedAt
  )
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
    readonly snapshotUpdatedAt?: number | undefined
    readonly roadmapUpdatedAt?: number | undefined
  } = {},
): ReconciledSnapshotRow {
  const {
    currentDraftStatus,
    snapshotUpdatedAt = 0,
    roadmapUpdatedAt = 0,
  } = options
  const preferRoadmap = isRoadmapFresher(
    currentDraftStatus,
    snapshotUpdatedAt,
    roadmapUpdatedAt,
  )
  const status = resolveSnapshotStatus(snapshot, {
    currentDraftStatus,
    snapshotUpdatedAt,
    roadmapUpdatedAt,
  })
  const lastPublishedAt =
    preferRoadmap &&
    status.isPublished &&
    currentDraftStatus.publication !== null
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
  const preferRoadmap = isRoadmapFresher(
    currentDraftStatus,
    snapshotUpdatedAt,
    roadmapUpdatedAt,
  )
  const isPublished = preferRoadmap
    ? currentDraftStatus.publication?.snapshotId === snapshot.id
    : snapshot.isPublished
  const isLatestDraft = preferRoadmap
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

/**
 * Counts how many saved items in a snapshot are placed on a public horizon (unplaced
 * items never appear on the public site; STY-042, STY-218 D3).
 */
export function publicSnapshotItemCount(
  items: readonly Pick<RoadmapItem, "placement">[],
): number {
  let count = 0
  for (const item of items) {
    if (item.placement !== null) count += 1
  }
  return count
}

function parseTimestamp(iso: string | undefined): number | null {
  if (iso === undefined) return null
  const parsed = Date.parse(iso)
  return Number.isNaN(parsed) ? null : parsed
}

/** Options for publication-status cache precedence checks (`STY-218` D6). */
export interface PublicationUpdateOptions {
  readonly replayed: boolean
  /**
   * Server-issued `publishedAt` of the publication known when an unpublish started.
   * Compared strictly against server `publishedAt` values (never a browser clock) so
   * a replayed unpublish cannot overwrite a later co-lead publication in cache.
   */
  readonly expectedPublishedAt?: string | undefined
  /** Server-issued `snapshotId` of the publication known when an unpublish started. */
  readonly expectedPublishedSnapshotId?: string | null | undefined
}

/**
 * Whether `incoming` should replace `cached` in the roadmap list after a publish or
 * unpublish answer (`STY-218` D6: a later publication takes precedence over a replayed
 * or older answer).
 */
export function shouldApplyPublicationUpdate(
  cached: Roadmap | undefined,
  incoming: Roadmap,
  options: PublicationUpdateOptions,
): boolean {
  if (cached === undefined) return true
  const cachedPublication = cached.draftStatus?.publication ?? null
  const incomingPublication = incoming.draftStatus?.publication ?? null
  const cachedPublishedMs = parseTimestamp(cachedPublication?.publishedAt)
  const incomingPublishedMs = parseTimestamp(incomingPublication?.publishedAt)
  if (
    cachedPublishedMs !== null &&
    incomingPublishedMs !== null &&
    cachedPublishedMs > incomingPublishedMs
  ) {
    return false
  }
  if (
    options.replayed &&
    incomingPublication === null &&
    cachedPublication !== null
  ) {
    const expectedMs = parseTimestamp(options.expectedPublishedAt)
    if (expectedMs === null) return false
    if (cachedPublishedMs !== null && cachedPublishedMs > expectedMs) {
      return false
    }
    if (
      options.expectedPublishedSnapshotId !== undefined &&
      options.expectedPublishedSnapshotId !== null &&
      cachedPublication.snapshotId !== options.expectedPublishedSnapshotId
    ) {
      return false
    }
  }
  return true
}

/** Replaces the matching roadmap in `roadmaps` only when `shouldApplyPublicationUpdate` holds. */
export function applyPublicationUpdate(
  roadmaps: readonly Roadmap[],
  incoming: Roadmap,
  options: PublicationUpdateOptions,
): readonly Roadmap[] {
  return roadmaps.map((each) =>
    each.id === incoming.id &&
    shouldApplyPublicationUpdate(each, incoming, options)
      ? incoming
      : each,
  )
}
