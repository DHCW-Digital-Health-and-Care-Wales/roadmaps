import { useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { FamilyInput } from "@/domain/roadmap/family-changes"
import type { Family } from "@/domain/roadmap/family"
import { AppError, toAppError } from "@/lib/errors"

import { useAddFamily } from "../hooks/use-family-changes"
import {
  ListLimitReached,
  ListWriteFailed,
  type ListNotice,
} from "../shared-lists/list-notices"
import { FamilyForm } from "./family-form"
import { useFamilyInputCheck } from "./use-family-input-check"

export interface AddFamilyFormProps {
  /** The family list as cached, which a new name must not match (S6). */
  families: readonly Family[]
  /** Whether the family can be given a Welsh name: API mode only (ADR-013, STY-274). */
  bilingual: boolean
  /** Whether saving is available: only with a usable family list (S7). */
  available: boolean
  /** A write is under way, or the panel is sliding away. */
  busy: boolean
  /** Closes the panel, with what the write did, if anything. */
  onDone: (notice: ListNotice | null) => void
}

const EMPTY: FamilyInput = { name: { en: "", cy: "" }, colour: "" }

/**
 * The side panel's form that adds a family with its name and colour (S2) and, where it
 * can have one, a Welsh name. Refused, it stays open with what was typed, saying why.
 */
export function AddFamilyForm({
  families,
  bilingual,
  available,
  busy,
  onDone,
}: AddFamilyFormProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const add = useAddFamily()
  const { problems, focusRequest, check, refuse } =
    useFamilyInputCheck(families)
  const [values, setValues] = useState(EMPTY)
  const [error, setError] = useState<AppError | null>(null)
  const [limitReached, setLimitReached] = useState(false)
  // The list is read again before the panel closes, and with it the family just added,
  // which would be marked as using its own colour.
  const [othersAtSubmit, setOthersAtSubmit] = useState(families)

  const submit = () => {
    const input = check(values)
    if (input === null) return
    setError(null)
    setLimitReached(false)
    setOthersAtSubmit(families)
    add.mutate(input, {
      onSuccess: (outcome) => {
        switch (outcome.status) {
          case "saved":
            onDone({ kind: "added", name: outcome.family.name })
            return
          case "unconfirmed":
            // The app is held, saying the family may have been added (DEF-015).
            onDone(null)
            return
          case "name-taken":
            refuse({ nameEn: "taken" })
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
    <>
      <DialogHeader>
        <DialogTitle id={titleId}>{t("roadmaps.families.add")}</DialogTitle>
      </DialogHeader>
      <FamilyForm
        labelledBy={titleId}
        bilingual={bilingual}
        values={values}
        others={busy ? othersAtSubmit : families}
        problems={problems}
        focusRequest={focusRequest}
        submitLabel={t("roadmaps.families.form.add")}
        busy={busy}
        available={available}
        notice={
          <>
            {error && (
              <ListWriteFailed
                title={t("roadmaps.families.notice.failed.add")}
                subject="families"
                error={error}
                onDismiss={() => {
                  setError(null)
                }}
              />
            )}
            {limitReached && (
              <ListLimitReached
                title={t("roadmaps.families.notice.limitReached.title")}
                description={t(
                  "roadmaps.families.notice.limitReached.description",
                )}
                onDismiss={() => {
                  setLimitReached(false)
                }}
              />
            )}
          </>
        }
        onChange={setValues}
        onSubmit={submit}
      />
    </>
  )
}
