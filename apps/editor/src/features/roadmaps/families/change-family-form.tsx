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
import { familyListQueryOptions } from "../hooks/roadmap-queries"
import { useChangeFamily } from "../hooks/use-family-changes"
import { useListsAdminRepository } from "../lists-admin-repository-context"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys, useRoadmapScope } from "../roadmap-scope"
import {
  affectsNothing,
  countOf,
  membersImpact,
  type ChangeImpact,
} from "../shared-lists/change-impact"
import { useUsageImpact } from "../shared-lists/use-usage-impact"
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
  /** The roadmaps as cached, which Google Sheets mode's confirmation names (S3). */
  roadmaps: readonly Roadmap[]
  /** Whether saving is available: only with a usable family list (S7). */
  available: boolean
  /** Whether the panel is open, rather than sliding away. */
  open: boolean
  /** A write is under way, or the panel is sliding away. */
  busy: boolean
  /** Closes the panel, with what the write did, if anything. */
  onDone: (notice: FamilyNotice | null) => void
}

/** What a change is confirmed against. */
interface Affected {
  impact: ChangeImpact
  /** The roadmaps Google Sheets mode rewrites with it; none in API mode, which never asks. */
  members: readonly Roadmap[]
}

interface Confirming extends Affected {
  changes: Partial<FamilyInput>
  /** Whether a write found these roadmaps, not those confirmed (S8). */
  membersChanged: boolean
}

function inputOf(family: Family): FamilyInput {
  return { name: family.name, colour: family.colour }
}

/** `values` with a field in conflict as it was decided. */
function decided(
  values: FamilyInput,
  conflict: FamilyConflict,
  keep: "pending" | "current",
): FamilyInput {
  return conflict.field === "name"
    ? { ...values, name: conflict[keep] }
    : { ...values, colour: conflict[keep] }
}

/**
 * The side panel that renames or recolours a family (S3–S9), a step at a time (STY-248
 * D5): the form; for a family roadmaps use, a confirmation naming them, asked again if
 * they changed (S8); and, after a refusal, each conflict to decide (S5), then the form
 * again. Focus goes to a new step's title, and back to Save changes from the
 * confirmation. Nothing changed closes the panel.
 *
 * API mode takes a Welsh name too, and reads what uses the family before it saves (STY-274);
 * Google Sheets mode names the roadmaps as cached (STY-248 D7).
 */
export function ChangeFamilyForm({
  family,
  families,
  roadmaps,
  available,
  open,
  busy,
  onDone,
}: ChangeFamilyFormProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const change = useChangeFamily()
  const admin = useListsAdminRepository(useRoadmapScope())
  const bilingual = admin !== null
  const keys = useRoadmapKeys()
  const familyList = familyListQueryOptions(useRoadmapRepository(), keys)
  const usage = useUsageImpact(open)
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
    return input === null ? null : changedFamilyFields(base, input)
  }

  const write = (
    changes: Partial<FamilyInput>,
    { impact, members }: Affected,
  ) => {
    change.mutate(
      { family: base, changes, members: members.map(({ id }) => id) },
      {
        onSuccess: (outcome) => {
          switch (outcome.status) {
            case "saved":
              onDone({
                kind:
                  countOf(impact.published) > 0 ? "changedPublic" : "changed",
                name: outcome.family.name,
              })
              return
            case "family-not-found":
              onDone({ kind: "gone" })
              return
            case "members-changed":
              confirm({
                changes,
                impact: membersImpact(outcome.members),
                members: outcome.members,
                membersChanged: true,
              })
              return
            case "name-taken":
              setConfirming(null)
              refuse({ nameEn: "taken" })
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
    const proceed = (affected: Affected) => {
      if (affectsNothing(affected.impact)) write(changes, affected)
      else confirm({ ...affected, changes, membersChanged: false })
    }
    if (admin === null) {
      const members = familyMembers(roadmaps, family.id)
      proceed({ impact: membersImpact(members), members })
      return
    }
    void usage.read(
      {
        entryId: family.id,
        list: familyList,
        readUsage: (options) => admin.getFamilyUsage(family.id, options),
      },
      {
        onRead: (impact) => {
          proceed({ impact, members: [] })
        },
        onGone: () => {
          onDone({ kind: "gone" })
        },
        onError: fail,
      },
    )
  }

  const decide = (conflict: FamilyConflict, keep: "pending" | "current") => {
    setBase((current) => rebasedOn(current, conflict))
    setValues((current) => decided(current, conflict, keep))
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
          bilingual={bilingual}
          onKeepMine={(conflict) => {
            decide(conflict, "pending")
          }}
          onUseTheirs={(conflict) => {
            decide(conflict, "current")
          }}
        />
      ) : confirming ? (
        <FamilyChangeConfirmation
          labelledBy={titleId}
          bilingual={bilingual}
          family={base}
          changes={confirming.changes}
          impact={confirming.impact}
          membersChanged={confirming.membersChanged}
          busy={busy}
          available={available}
          onConfirm={() => {
            write(confirming.changes, confirming)
          }}
          onBack={() => {
            setConfirming(null)
            setStepFocus({ on: "save" })
          }}
        />
      ) : (
        <FamilyForm
          labelledBy={titleId}
          bilingual={bilingual}
          values={values}
          problems={problems}
          focusRequest={focusRequest}
          submitLabel={t("roadmaps.families.form.save")}
          submitRef={saveRef}
          busy={busy}
          reading={usage.reading}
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
