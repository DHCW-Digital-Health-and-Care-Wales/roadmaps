import type { LocalisedText } from "./localised-text"

/** A roadmap's own copy of its family and category, as its row holds them (ADR-013). */
interface RoadmapCopiedCells {
  family: LocalisedText | null
  /** Lower-case `#rrggbb`, or `null` when blank or not a colour. */
  colour: string | null
  /** The category's English name as written, `""` for none. */
  category: string
}

/** A roadmap's active publication in API mode (STY-222, STY-187 D7). */
interface RoadmapPublication {
  readonly snapshotId: string
  /** ISO-8601 UTC timestamp of when this publication was created. */
  readonly publishedAt: string
}

/**
 * A roadmap's shared-draft and active-publication snapshot status in API mode (STY-222,
 * STY-187 D7). Omitted in Google Sheets mode, which has no snapshots.
 */
export interface RoadmapDraftStatus {
  readonly latestSnapshotId: string
  readonly publication: RoadmapPublication | null
  readonly hasUnpublishedChanges: boolean
}

/**
 * A roadmap the user can open, with what the roadmap list holds about it (ADR-009).
 * Optional text is `null` when it has no English, so no screen renders an empty part.
 */
export interface Roadmap {
  /** URL-safe and stable for a given data source. */
  id: string
  /**
   * Where its items are kept, as the data source names them; several roadmap rows may
   * share an id but not this. Compared to find the roadmap again, never shown.
   */
  itemsLocation: string
  /** Its English is never empty. */
  title: LocalisedText
  /** Whether the public site shows it. */
  published: boolean
  /**
   * As shown: the listed category's name, else `null` (none, or one not in the list).
   * With no category list, a public-site spelling, in English only (ADR-013).
   */
  category: LocalisedText | null
  /** The listed category's id; `null` with no category list. */
  categoryId: string | null
  /** As shown: the listed family's name, else the row's own (ADR-013). */
  family: LocalisedText | null
  /** The listed family's id; `null` for a family not in the list, or no list. */
  familyId: string | null
  /**
   * What its row's own copied cells hold, as read, whatever the lists say: the base a
   * "Make it match" is refused against when a co-lead edits one (STY-030 S4).
   */
  copied: RoadmapCopiedCells
  /**
   * Its row's copied family or category cells differ from the list's values, which are
   * the ones shown (ADR-013).
   */
  outOfStep: boolean
  /** Its row names a family the family list doesn't have (STY-027 S8). */
  familyNotListed: boolean
  statusLabel: LocalisedText | null
  /** Free text as written, never split into names, e.g. "Alex Jones, Sam Evans". */
  productLead: string | null
  /** A calendar date, `YYYY-MM-DD`. */
  lastUpdated: string | null
  /**
   * Lower-case `#rrggbb`, decorative only: the listed family's, else the row's own;
   * `null`: the interface's default.
   */
  colour: string | null
  vision: LocalisedText | null
  serviceDescription: LocalisedText | null
  /**
   * Whether the person using the editor may change it: its items, its product details
   * and its order (ADR-019). Every person may in a data source with no roles.
   */
  canEdit: boolean
  /** Whether they may publish or unpublish it (ADR-019), as `canEdit` is given. */
  canPublish: boolean
  /**
   * Whether the signed-in person holds their own private scratch of this roadmap on the
   * server (STY-183 D7, D10). Always `false` when they may not edit it, or in a data
   * source with no server scratches.
   */
  hasScratch: boolean
  /**
   * Shared-draft and active-publication snapshot status in API mode (STY-222, STY-187
   * D7). Omitted (`undefined`) in Google Sheets mode, which has no snapshots.
   */
  draftStatus?: RoadmapDraftStatus | undefined
}

/**
 * The publication status a roadmap's header and controls act on (STY-228).
 *
 * - `"not-published"`: not on the public site (Sheets `!published`, or API
 *   `!published` / `publication === null`, Design `3A4`).
 * - `"up-to-date"`: published in API mode and matching the shared draft (`3A1`).
 * - `"draft-ahead"`: published in API mode with unpublished shared-draft changes
 *   ahead of the active publication (`3A2` / `3A3`).
 */
export type RoadmapPublicationState =
  | { readonly kind: "not-published" }
  | { readonly kind: "up-to-date"; readonly publishedAt: string }
  | { readonly kind: "draft-ahead"; readonly publishedAt: string }

/**
 * Classifies a roadmap's publication status in one place (STY-228). Returns
 * `undefined` when a Google Sheets roadmap (`draftStatus === undefined`) is published,
 * because Sheets mode has no snapshots and shows no header cue once published.
 */
export function publicationState(
  roadmap: Pick<Roadmap, "published" | "draftStatus">,
): RoadmapPublicationState | undefined {
  if (!roadmap.published) return { kind: "not-published" }
  if (roadmap.draftStatus === undefined) return undefined
  const { publication, hasUnpublishedChanges } = roadmap.draftStatus
  if (publication === null) return { kind: "not-published" }
  return hasUnpublishedChanges
    ? { kind: "draft-ahead", publishedAt: publication.publishedAt }
    : { kind: "up-to-date", publishedAt: publication.publishedAt }
}
