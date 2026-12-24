import { useTranslation } from "react-i18next"

import type { LocalisedText } from "@/domain/roadmap/localised-text"
import {
  abbreviationOf,
  type OrganisationConflict,
} from "@/domain/roadmap/organisation-changes"

import { EntryNames } from "../shared-lists/entry-name"
import { ListConflictReview } from "../shared-lists/list-conflict-review"

export interface OrganisationConflictReviewProps {
  conflicts: readonly OrganisationConflict[]
  onDecide: (
    conflict: OrganisationConflict,
    keep: "pending" | "current",
  ) => void
}

/** The panel's step for an organisation's change someone else's stopped (STY-275 S2). */
export function OrganisationConflictReview({
  conflicts,
  onDecide,
}: OrganisationConflictReviewProps) {
  const { t } = useTranslation()
  /** Only an abbreviation can be left out whole. */
  const shown = (text: LocalisedText) =>
    abbreviationOf(text) ? (
      <EntryNames name={text} />
    ) : (
      t("roadmaps.families.organisations.noAbbreviation")
    )
  return (
    <ListConflictReview
      title={t("roadmaps.families.organisations.refused")}
      conflicts={conflicts.map((conflict) => ({
        key: conflict.field,
        field: t(`roadmaps.families.organisations.columns.${conflict.field}`),
        yours: shown(conflict.pending),
        theirs: shown(conflict.current),
        onKeepMine: () => {
          onDecide(conflict, "pending")
        },
        onUseTheirs: () => {
          onDecide(conflict, "current")
        },
      }))}
    />
  )
}
