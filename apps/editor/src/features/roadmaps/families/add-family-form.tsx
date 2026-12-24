import { TriangleAlertIcon } from "lucide-react"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import type { FamilyInput } from "@/domain/roadmap/family-changes"
import type { Family } from "@/domain/roadmap/family"
import { AppError, toAppError } from "@/lib/errors"

import { useAddFamily } from "../hooks/use-family-changes"
import { FamilyForm } from "./family-form"
import type { FamilyNotice } from "./family-outcome-notice"
import { FamilyWriteFailed } from "./family-write-failed"
import { useFamilyInputCheck } from "./use-family-input-check"

export interface AddFamilyFormProps {
  /** The family list as cached, which a new name must not match (S6). */
  families: readonly Family[]
  /** Whether saving is available: only with a usable family list (S7). */
  available: boolean
  onAdded: (notice: FamilyNotice) => void
  onCancel: () => void
}

const EMPTY: FamilyInput = { name: "", colour: "" }

/**
 * Adds a family with its name and colour and no Welsh name (S2). Refused, it stays open
 * with what was typed, saying why.
 */
export function AddFamilyForm({
  families,
  available,
  onAdded,
  onCancel,
}: AddFamilyFormProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const add = useAddFamily()
  const { problems, focusRequest, check, refuse } =
    useFamilyInputCheck(families)
  const [values, setValues] = useState(EMPTY)
  const [error, setError] = useState<AppError | null>(null)
  const [limitReached, setLimitReached] = useState(false)

  const submit = () => {
    const input = check(values)
    if (input === null) return
    setError(null)
    setLimitReached(false)
    add.mutate(input, {
      onSuccess: (outcome) => {
        switch (outcome.status) {
          case "saved":
            onAdded({ kind: "added", name: outcome.family.name.en })
            return
          case "unconfirmed":
            // The app is held, saying the family may have been added (DEF-015).
            onCancel()
            return
          case "name-taken":
            refuse({ name: "taken" })
            return
          case "limit-reached":
            setLimitReached(true)
            return
          case "refused":
          case "members-changed":
          case "family-not-found":
            // A change's outcomes, which no addition comes to.
            setError(new AppError("unknown"))
            return
        }
      },
      onError: (cause) => {
        setError(toAppError(cause))
      },
    })
  }

  return (
    <div className="flex flex-col gap-4 border bg-card p-4">
      <h3 id={titleId} className="text-heading-s">
        {t("roadmaps.families.add")}
      </h3>
      {error && (
        <FamilyWriteFailed
          action="add"
          error={error}
          onDismiss={() => {
            setError(null)
          }}
        />
      )}
      {limitReached && (
        <DismissibleNotice
          role="alert"
          variant="warning"
          Icon={TriangleAlertIcon}
          title={t("roadmaps.families.notice.limitReached.title")}
          onDismiss={() => {
            setLimitReached(false)
          }}
          className="max-w-2xl"
        >
          <p>{t("roadmaps.families.notice.limitReached.description")}</p>
        </DismissibleNotice>
      )}
      <FamilyForm
        labelledBy={titleId}
        values={values}
        problems={problems}
        focusRequest={focusRequest}
        submitLabel={t("roadmaps.families.form.add")}
        busy={add.isPending}
        available={available}
        onChange={setValues}
        onSubmit={submit}
        onCancel={onCancel}
      />
    </div>
  )
}
