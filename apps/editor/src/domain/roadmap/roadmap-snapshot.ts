import type { LocalisedText } from "./localised-text"
import type { Organisation } from "./organisation"
import type { RoadmapDraftStatus } from "./roadmap"
import type { RoadmapItem } from "./roadmap-item"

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

/**
 * Shared metadata for one stored roadmap snapshot (STY-184 D5, D8–D9). Reused by the
 * single-snapshot detail read (STY-229) and the paginated snapshots list (STY-188).
 */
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
