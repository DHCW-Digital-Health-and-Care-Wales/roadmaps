import { TriangleAlertIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import type { FamilyInput } from "@/domain/roadmap/family-changes"
import type { Family } from "@/domain/roadmap/family"

import { usePublishTimingKey } from "../publish-timing-key"
import { countOf, type ChangeImpact } from "../shared-lists/change-impact"
import { changedNames } from "../shared-lists/changed-names"
import {
  ListChangeConfirmation,
  type ChangedField,
} from "../shared-lists/list-change-confirmation"
import { FamiliesUnavailable } from "./families-unavailable"

export interface FamilyChangeConfirmationProps {
  /** The id of the panel's title. */
  labelledBy: string
  /** Whether names are in both languages, each tagged with its own (API mode). */
  bilingual: boolean
  family: Family
  changes: Partial<FamilyInput>
  impact: ChangeImpact
  /** Whether a re-read found these roadmaps different from those confirmed (S8). */
  membersChanged: boolean
  busy: boolean
  /** Whether saving is available: only with a usable family list (S7). */
  available: boolean
  onConfirm: () => void
  onBack: () => void
}

/** The panel's step before a family change that affects roadmaps (S3). */
export function FamilyChangeConfirmation({
  labelledBy,
  bilingual,
  family,
  changes,
  impact,
  membersChanged,
  busy,
  available,
  onConfirm,
  onBack,
}: FamilyChangeConfirmationProps) {
  const { t } = useTranslation()
  const timingKey = usePublishTimingKey()
  const published = countOf(impact.published)
  const total = published + countOf(impact.unpublished)
  const changedFields = useChangedFields(family, changes, bilingual)
  const notPublicKey = impact.usage
    ? "roadmaps.families.confirm.notPublicApi"
    : "roadmaps.families.confirm.notPublic"

  return (
    <ListChangeConfirmation
      labelledBy={labelledBy}
      changes={changedFields}
      impact={impact}
      notice={
        <>
          {!available && <FamiliesUnavailable role="alert" />}
          {membersChanged && (
            <Alert variant="warning">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertContent>
                <AlertDescription>
                  {t("roadmaps.families.confirm.membersChanged")}
                </AlertDescription>
              </AlertContent>
            </Alert>
          )}
        </>
      }
      confirmLabel={t("roadmaps.families.confirm.action")}
      busy={busy}
      available={available}
      onConfirm={onConfirm}
      onBack={onBack}
    >
      {impact.usage === null && (
        <p>{t("roadmaps.families.confirm.roadmaps", { count: total })}</p>
      )}
      {total > 0 && (
        <p>
          {t(
            published > 0
              ? timingKey("roadmaps.sharedLists.confirm.public")
              : notPublicKey,
          )}
        </p>
      )}
    </ListChangeConfirmation>
  )
}

/** Each value changed, before and after: a name's languages apart, tagged if `bilingual`. */
function useChangedFields(
  family: Family,
  changes: Partial<FamilyInput>,
  bilingual: boolean,
): ChangedField[] {
  const { t } = useTranslation()
  const name = changes.name ?? family.name
  const colour = changes.colour ?? family.colour
  return [
    ...(bilingual
      ? changedNames(family.name, name)
      : changedNames(family.name, name, () =>
          t("roadmaps.families.form.name"),
        )),
    ...(colour === family.colour
      ? []
      : [
          {
            key: "colour",
            field: t("roadmaps.families.form.colour"),
            from: family.colour,
            to: colour,
          },
        ]),
  ]
}
