import { useTranslation } from "react-i18next"

import {
  changedTexts,
  organisationInputOf,
  type OrganisationEdit,
} from "@/domain/roadmap/organisation-changes"

import { countOf, type ChangeImpact } from "../shared-lists/change-impact"
import { changedNames } from "../shared-lists/changed-names"
import { EntryNameLabel } from "../shared-lists/entry-name"
import {
  ListChangeConfirmation,
  type ChangedField,
} from "../shared-lists/list-change-confirmation"

export interface OrganisationChangeConfirmationProps {
  /** The id of the panel's title. */
  labelledBy: string
  edit: OrganisationEdit
  impact: ChangeImpact
  busy: boolean
  onConfirm: () => void
  onBack: () => void
}

/** The panel's step before a change to an organisation that items use (STY-275 S2). */
export function OrganisationChangeConfirmation({
  edit,
  impact,
  ...step
}: OrganisationChangeConfirmationProps) {
  const { t } = useTranslation()
  return (
    <ListChangeConfirmation
      changes={useChangedFields(edit)}
      impact={impact}
      confirmLabel={t("roadmaps.families.organisations.confirm")}
      {...step}
    >
      <p>
        {countOf(impact.published) > 0
          ? t("roadmaps.sharedLists.confirm.publicApi")
          : t("roadmaps.families.organisations.notPublic")}
      </p>
    </ListChangeConfirmation>
  )
}

/** Each text and language `edit` changes, then the national flag, before and after. */
function useChangedFields(edit: OrganisationEdit): ChangedField[] {
  const { t } = useTranslation()
  const { organisation, input } = edit
  const base = organisationInputOf(organisation)
  const flag = (national: boolean) =>
    national
      ? t("roadmaps.families.organisations.nationalYes")
      : t("roadmaps.families.organisations.nationalNo")
  return [
    ...changedTexts(edit).flatMap((text) =>
      changedNames(
        base[text],
        input[text],
        (language) => (
          <EntryNameLabel
            language={language}
            label={t(`roadmaps.families.organisations.columns.${text}`)}
          />
        ),
        text,
      ),
    ),
    ...(base.national === input.national
      ? []
      : [
          {
            key: "national",
            field: t("roadmaps.families.organisations.form.national"),
            from: flag(base.national),
            to: flag(input.national),
          },
        ]),
  ]
}
