import type { Roadmap } from "./roadmap"

/**
 * The change cues shown for one roadmap in API mode (`STY-189` S1, D5, D6, D11–D13;
 * reused by `STY-219` navigation). Distinct from `Not published` (`!roadmap.published`),
 * which is shown separately and does not count as a change cue.
 */
export interface RoadmapChangeCues {
  /** Shared draft differs from the active publication (visible to every member, including Viewers). */
  readonly unpublishedDraft: boolean
  /** Signed-in editor has confirmed server private edits or unsynced local edits (`canEdit` required). */
  readonly privateEdits: boolean
}

export const NO_CHANGE_CUES: RoadmapChangeCues = {
  unpublishedDraft: false,
  privateEdits: false,
}

/** Whether a roadmap has at least one API-mode change cue. */
export function hasAnyChangeCue(cues: RoadmapChangeCues): boolean {
  return cues.unpublishedDraft || cues.privateEdits
}

/**
 * Derives one API-mode roadmap's change cues from the cached list entry and whether
 * this tab currently holds an unsynced local edit delta for it (`STY-189` D11–D13).
 *
 * - `unpublishedDraft` holds only when the roadmap is published and
 *   `draftStatus.hasUnpublishedChanges` is `true` (never for unpublished roadmaps or
 *   Google Sheets entries without `draftStatus`).
 * - `privateEdits` holds only while `roadmap.canEdit` is `true` and either the server
 *   list confirms `hasScratch` or this tab holds an unsynced local delta (not merely
 *   previously synced edits left in memory). Loss of edit access (`!canEdit`) clears
 *   `privateEdits` immediately without touching recovery or leave warnings (`D12`, `D15`).
 */
export function roadmapChangeCues(
  roadmap: Pick<
    Roadmap,
    "published" | "canEdit" | "hasScratch" | "draftStatus"
  >,
  hasUnsyncedLocalEdits: boolean,
): RoadmapChangeCues {
  const unpublishedDraft =
    roadmap.published && roadmap.draftStatus?.hasUnpublishedChanges === true
  const privateEdits =
    roadmap.canEdit && (roadmap.hasScratch || hasUnsyncedLocalEdits)
  if (!unpublishedDraft && !privateEdits) return NO_CHANGE_CUES
  return { unpublishedDraft, privateEdits }
}

/**
 * Reconciles every listed API-mode roadmap against the tenant's unsynced local edit IDs
 * (`STY-189` D9, D11; shared with `STY-219`). Contains only roadmaps with at least one
 * cue, so `.size` is the distinct count of roadmaps with unpublished draft changes or
 * the caller's private edits (counting both on one roadmap once and never counting
 * `Not published` alone).
 */
export function reconcileRoadmapChangeCues(
  roadmaps: readonly Pick<
    Roadmap,
    "id" | "published" | "canEdit" | "hasScratch" | "draftStatus"
  >[],
  unsyncedLocalIds: ReadonlySet<string>,
): ReadonlyMap<string, RoadmapChangeCues> {
  const result = new Map<string, RoadmapChangeCues>()
  for (const roadmap of roadmaps) {
    const cues = roadmapChangeCues(roadmap, unsyncedLocalIds.has(roadmap.id))
    if (hasAnyChangeCue(cues)) result.set(roadmap.id, cues)
  }
  return result
}

/**
 * Which combination of change cues is present on a roadmap or closed product family:
 * `"private"` alone, `"draft"` alone, or `"both"`.
 */
export type ChangeCueKind = "private" | "draft" | "both"

/**
 * Classifies reconciled cues once so every UI surface maps them via a lookup table,
 * returning `null` when neither cue holds.
 */
export function changeCueKind(cues: RoadmapChangeCues): ChangeCueKind | null {
  if (cues.privateEdits && cues.unpublishedDraft) return "both"
  if (cues.privateEdits) return "private"
  if (cues.unpublishedDraft) return "draft"
  return null
}

/**
 * Combines the change cues of several roadmaps (for example a closed product family in
 * navigation, `STY-219` D3): each reason holds when at least one roadmap carries it,
 * possibly on different roadmaps.
 */
export function combineRoadmapChangeCues(
  entries: Iterable<RoadmapChangeCues>,
): RoadmapChangeCues {
  let unpublishedDraft = false
  let privateEdits = false
  for (const entry of entries) {
    if (entry.unpublishedDraft) unpublishedDraft = true
    if (entry.privateEdits) privateEdits = true
    if (unpublishedDraft && privateEdits) break
  }
  if (!unpublishedDraft && !privateEdits) return NO_CHANGE_CUES
  return { unpublishedDraft, privateEdits }
}
