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

/**
 * Canonical icon and catalogue-key definitions for API-mode change cues, in Pass 3 card
 * order: shared changes first, then the signed-in editor's private edits (`STY-189`
 * D5–D6; reused by `STY-219` navigation).
 */
export const CHANGE_CUE_DEFINITIONS: readonly ChangeCueDefinition[] = [
  {
    key: "unpublishedDraft",
    icon: FilePenLineIcon,
    labelKey: "roadmaps.draftStatus.unpublishedChanges",
  },
  {
    key: "privateEdits",
    icon: UserRoundPenIcon,
    labelKey: "roadmaps.privateEdits.cue",
  },
]
