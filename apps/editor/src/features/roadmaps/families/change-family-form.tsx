import { useEffect, useId, useRef, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

import { DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  changedFamilyFields,
  familyMembers,
  rebasedOn,
  type FamilyConflict,
  type FamilyInput,
} from "@/domain/roadmap/family-changes"
import type { Family } from "@/domain/roadmap/family"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { AppError, toAppError } from "@/lib/errors"

import { ContentText } from "../components/content-text"
import { useChangeFamily } from "../hooks/use-family-changes"
import { FamilyChangeConfirmation } from "./family-change-confirmation"
import { FamilyConflictReview } from "./family-conflict-review"
import { FamilyForm } from "./family-form"
import type { FamilyNotice } from "./family-outcome-notice"
import { FamilyWriteFailed } from "./family-write-failed"
import { useFamilyInputCheck } from "./use-family-input-check"

export interface ChangeFamilyFormProps {
  /** The family as cached when the form opened: the base each change is checked against. */
  family: Family
  /** The family list as cached, which a new name must not match (S6). */
  families: readonly Family[]
  /** The roadmaps as cached, which the confirmation names (S3). */
  roadmaps: readonly Roadmap[]
  /** Whether saving is available: only with a usable family list (S7). */
  available: boolean
  /** A write is under way, or the panel is sliding away. */
  busy: boolean
  /** Closes the panel, with what the write did, if anything. */
  onDone: (notice: FamilyNotice | null) => void
}

interface Confirming {
  members: readonly Roadmap[]
  /** Whether a write found these roadmaps, not those confirmed (S8). */
  changed: boolean
}

function inputOf(family: Family): FamilyInput {
  return { name: family.name.en, colour: family.colour }
}

/**
 * The side panel that renames or recolours a family (S3–S9), a step at a time (STY-248
 * D5): the form; for a family with roadmaps, a confirmation naming them, asked again if
 * they changed (S8); and, after a refusal, each conflict to decide (S5), then the form
 * again. Focus goes to a new step's title, and back to Save changes from the
 * confirmation. Nothing changed closes the panel.
 */
export function ChangeFamilyForm({
  family,
  families,
  roadmaps,
  available,
  busy,
  onDone,
}: ChangeFamilyFormProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const change = useChangeFamily()
  const [base, setBase] = useState(family)
  const { problems, focusRequest, check, refuse } = useFamilyInputCheck(
    families,
    base,
  )
  const [values, setValues] = useState(() => inputOf(family))
  const [conflicts, setConflicts] = useState<readonly FamilyConflict[]>([])
  const [confirming, setConfirming] = useState<Confirming | null>(null)
  const [error, setError] = useState<AppError | null>(null)
  // Where focus goes as a step is shown: each new request moves it once.
  const [stepFocus, setStepFocus] = useState<{ on: "title" | "save" } | null>(
    null,
  )
  const titleRef = useRef<HTMLHeadingElement>(null)
  const saveRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (stepFocus === null) return
    const ref = stepFocus.on === "title" ? titleRef : saveRef
    ref.current?.focus()
  }, [stepFocus])

  const confirm = (next: Confirming) => {
    setConfirming(next)
    setStepFocus({ on: "title" })
  }

  const fail = (cause: AppError) => {
    setError(cause)
    if (confirming === null) return
    setConfirming(null)
    setStepFocus({ on: "title" })
  }

  /** The checked input's fields that differ from the base, or `null` when it has a problem. */
  const checkedChanges = (): Partial<FamilyInput> | null => {
    const input = check(values)
    return input === null ? null : changedFamilyFields(base, values, input)
  }

  const write = (members: readonly Roadmap[]) => {
    const changes = checkedChanges()
    if (changes === null) {
      setConfirming(null)
      return
    }
    change.mutate(
      { family: base, changes, members: members.map(({ id }) => id) },
      {
        onSuccess: (outcome) => {
          switch (outcome.status) {
            case "saved":
              onDone({
                kind: members.some(({ published }) => published)
                  ? "changedPublic"
                  : "changed",
                name: outcome.family.name.en,
              })
              return
            case "family-not-found":
              onDone({ kind: "gone" })
              return
            case "members-changed":
              confirm({ members: outcome.members, changed: true })
              return
            case "name-taken":
              setConfirming(null)
              refuse({ name: "taken" })
              return
            case "refused":
              setConfirming(null)
              setConflicts(outcome.conflicts)
              setStepFocus({ on: "title" })
              return
            case "unconfirmed":
              // The app is held, saying the family may have been saved (DEF-015).
              onDone(null)
              return
            case "limit-reached":
              // An addition's outcome, which no change comes to.
              fail(new AppError("unknown"))
              return
          }
        },
        onError: (cause) => {
          fail(toAppError(cause))
        },
      },
    )
  }

  const submit = () => {
    const changes = checkedChanges()
    if (changes === null) return
    if (changes.name === undefined && changes.colour === undefined) {
      onDone(null)
      return
    }
    setError(null)
    const members = familyMembers(roadmaps, family.id)
    if (members.length > 0) confirm({ members, changed: false })
    else write([])
  }

  const decide = (conflict: FamilyConflict, keep: "mine" | "theirs") => {
    setBase((current) => rebasedOn(current, conflict))
    if (keep === "theirs") {
      setValues((current) => ({
        ...current,
        [conflict.field]: conflict.current,
      }))
    }
    setConflicts((current) =>
      current.filter(({ field }) => field !== conflict.field),
    )
    // The button pressed goes with its conflict.
    setStepFocus({ on: "title" })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle
          ref={titleRef}
          id={titleId}
          tabIndex={-1}
          className="wrap-anywhere"
        >
          <Trans
            i18nKey={
              confirming
                ? "roadmaps.families.confirm.title"
                : "roadmaps.families.form.changeTitle"
            }
            components={{ name: <ContentText value={family.name} /> }}
          />
        </DialogTitle>
      </DialogHeader>
      {conflicts.length > 0 ? (
        <FamilyConflictReview
          conflicts={conflicts}
          onKeepMine={(conflict) => {
            decide(conflict, "mine")
          }}
          onUseTheirs={(conflict) => {
            decide(conflict, "theirs")
          }}
        />
      ) : confirming ? (
        <FamilyChangeConfirmation
          labelledBy={titleId}
          members={confirming.members}
          membersChanged={confirming.changed}
          busy={busy}
          available={available}
          onConfirm={() => {
            write(confirming.members)
          }}
          onBack={() => {
            setConfirming(null)
            setStepFocus({ on: "save" })
          }}
        />
      ) : (
        <FamilyForm
          labelledBy={titleId}
          values={values}
          problems={problems}
          focusRequest={focusRequest}
          submitLabel={t("roadmaps.families.form.save")}
          submitRef={saveRef}
          busy={busy}
          available={available}
          notice={
            error && (
              <FamilyWriteFailed
                action="change"
                error={error}
                onDismiss={() => {
                  setError(null)
                }}
              />
            )
          }
          onChange={setValues}
          onSubmit={submit}
        />
      )}
    </>
  )
}
