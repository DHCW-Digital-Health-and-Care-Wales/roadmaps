import { useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { Organisation } from "@/domain/roadmap/organisation"
import {
  abbreviationField,
  checkOrganisationInput,
  shortNameListed,
  type OrganisationField,
  type OrganisationInput,
} from "@/domain/roadmap/organisation-changes"
import { toAppError, type AppError } from "@/lib/errors"

import { useAddOrganisation } from "../hooks/use-organisation-changes"
import {
  ListLimitReached,
  ListWriteFailed,
  type ListNotice,
} from "../shared-lists/list-notices"
import { useInputCheck } from "../shared-lists/use-input-check"
import { OrganisationForm } from "./organisation-form"

/** The form's inputs, in the order they are filled in. */
const FIELDS: readonly OrganisationField[] = [
  "nameEn",
  "nameCy",
  "shortNameEn",
  "shortNameCy",
  "abbreviationEn",
  "abbreviationCy",
]

const BLANK: OrganisationInput = {
  name: { en: "", cy: "" },
  shortName: { en: "", cy: "" },
  abbreviation: { en: "", cy: "" },
  national: false,
}

export interface AddOrganisationFormProps {
  /** The organisations as cached, whose names a new one is checked against. */
  organisations: readonly Organisation[]
  /** A write is under way, or the panel is sliding away. */
  busy: boolean
  /** Closes the panel, with what the write did, if anything. */
  onDone: (notice: ListNotice | null) => void
}

/**
 * The side panel's form that adds an organisation (STY-246 S1). Refused, it stays open
 * with what was typed, saying why.
 */
export function AddOrganisationForm({
  organisations,
  busy,
  onDone,
}: AddOrganisationFormProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const add = useAddOrganisation()
  const { problems, focusRequest, check, refuse } = useInputCheck(
    FIELDS,
    (typed: OrganisationInput) => checkOrganisationInput(typed, organisations),
  )
  const [values, setValues] = useState(BLANK)
  /** Why the last attempt wrote nothing, where no field is at fault. */
  const [failure, setFailure] = useState<AppError | "limit-reached" | null>(
    null,
  )
  const dismissFailure = () => {
    setFailure(null)
  }

  const submit = () => {
    const input = check(values)
    if (input === null) return
    setFailure(null)
    add.mutate(input, {
      onSuccess: (outcome) => {
        switch (outcome.status) {
          case "saved":
            onDone({ kind: "added", name: outcome.organisation.name })
            return
          case "unconfirmed":
            // The app is held, saying the organisation may have been saved (DEF-015).
            onDone(null)
            return
          case "name-taken":
            refuse({ nameEn: "taken" })
            return
          case "abbreviation-taken": {
            const field = abbreviationField(
              outcome.language,
              input.abbreviation,
            )
            refuse({ [field]: "taken" })
            return
          }
          case "limit-reached":
            setFailure("limit-reached")
            return
        }
      },
      onError: (cause) => {
        setFailure(toAppError(cause))
      },
    })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle id={titleId}>
          {t("roadmaps.families.organisations.add")}
        </DialogTitle>
      </DialogHeader>
      <OrganisationForm
        labelledBy={titleId}
        values={values}
        problems={problems}
        focusRequest={focusRequest}
        shortNameShared={shortNameListed(values.shortName, organisations)}
        submitLabel={t("roadmaps.families.organisations.submit")}
        busy={busy}
        notice={
          failure === "limit-reached" ? (
            <ListLimitReached
              title={t("roadmaps.families.organisations.limitReached.title")}
              description={t(
                "roadmaps.families.organisations.limitReached.description",
              )}
              onDismiss={dismissFailure}
            />
          ) : (
            failure && (
              <ListWriteFailed
                title={t("roadmaps.families.organisations.failed.add")}
                subject="organisations"
                error={failure}
                onDismiss={dismissFailure}
              />
            )
          )
        }
        onChange={setValues}
        onSubmit={submit}
      />
    </>
  )
}
