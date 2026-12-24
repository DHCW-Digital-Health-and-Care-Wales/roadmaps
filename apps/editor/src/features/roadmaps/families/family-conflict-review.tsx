import { useTranslation } from "react-i18next"

import type { FamilyConflict } from "@/domain/roadmap/family-changes"
import type { LocalisedText } from "@/domain/roadmap/localised-text"

import { WrittenText } from "../components/content-text"
import { EntryNames } from "../shared-lists/entry-name"
import { ListConflictReview } from "../shared-lists/list-conflict-review"

export interface FamilyConflictReviewProps {
  conflicts: readonly FamilyConflict[]
  /** Whether a name is shown in both languages: API mode only (ADR-013, STY-274). */
  bilingual: boolean
  onKeepMine: (conflict: FamilyConflict) => void
  onUseTheirs: (conflict: FamilyConflict) => void
}

/** The panel's step for a family change someone else's stopped (S5). */
export function FamilyConflictReview({
  conflicts,
  bilingual,
  onKeepMine,
  onUseTheirs,
}: FamilyConflictReviewProps) {
  const { t } = useTranslation()
  const shownName = (name: LocalisedText) =>
    bilingual ? (
      <EntryNames name={name} />
    ) : (
      <WrittenText written="en" text={name.en} />
    )
  return (
    <ListConflictReview
      title={t("roadmaps.families.refused.title")}
      conflicts={conflicts.map((conflict) => ({
        key: conflict.field,
        ...(conflict.field === "name"
          ? {
              field: bilingual
                ? t("roadmaps.sharedLists.name")
                : t("roadmaps.families.form.name"),
              yours: shownName(conflict.pending),
              theirs: shownName(conflict.current),
            }
          : {
              field: t("roadmaps.families.form.colour"),
              yours: conflict.pending,
              theirs: conflict.current,
            }),
        onKeepMine: () => {
          onKeepMine(conflict)
        },
        onUseTheirs: () => {
          onUseTheirs(conflict)
        },
      }))}
    />
  )
}
