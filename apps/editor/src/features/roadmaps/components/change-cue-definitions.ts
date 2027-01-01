import type { ParseKeys } from "i18next"
import {
  FilePenLineIcon,
  type LucideIcon,
  UserRoundPenIcon,
} from "lucide-react"

import type { RoadmapChangeCues } from "@/domain/roadmap/roadmap-change-cues"

type ChangeCueKey = keyof RoadmapChangeCues

interface ChangeCueDefinition {
  readonly key: ChangeCueKey
  readonly icon: LucideIcon
  readonly labelKey: ParseKeys
}

export const UNPUBLISHED_DRAFT_CUE: ChangeCueDefinition = {
  key: "unpublishedDraft",
  icon: FilePenLineIcon,
  labelKey: "roadmaps.draftStatus.unpublishedChanges",
}

const PRIVATE_EDITS_CUE: ChangeCueDefinition = {
  key: "privateEdits",
  icon: UserRoundPenIcon,
  labelKey: "roadmaps.privateEdits.cue",
}

/**
 * Canonical icon and catalogue-key definitions for API-mode change cues, in Pass 3 card
 * (1C) order: shared changes first, then the signed-in editor's private edits (`STY-189`
 * D5–D6).
 */
export const CHANGE_CUE_DEFINITIONS: readonly ChangeCueDefinition[] = [
  UNPUBLISHED_DRAFT_CUE,
  PRIVATE_EDITS_CUE,
]

/**
 * The same canonical cue definitions in Pass 3 navigation (2C) order: private edits on
 * the left, shared changes on the right (`STY-189` D6, `STY-219`).
 */
export const NAVIGATION_CHANGE_CUE_DEFINITIONS: readonly ChangeCueDefinition[] =
  [PRIVATE_EDITS_CUE, UNPUBLISHED_DRAFT_CUE]
