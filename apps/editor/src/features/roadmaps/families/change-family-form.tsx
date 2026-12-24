import { useId, useState } from "react"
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
  countOf,
  membersImpact,
  type ChangeImpact,
} from "../shared-lists/change-impact"
import { ListWriteFailed, type ListNotice } from "../shared-lists/list-notices"
import { useChangeSteps } from "../shared-lists/use-change-steps"
import { useUsageImpact } from "../shared-lists/use-usage-impact"
import { FamilyChangeConfirmation } from "./family-change-confirmation"
import { FamilyConflictReview } from "./family-conflict-review"
import { FamilyForm } from "./family-form"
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
  onDone: (notice: ListNotice | null) => void
}

/** A change, and what it is confirmed against. */
interface Asked {
  changes: Partial<FamilyInput>
  impact: ChangeImpact
  /** The roadmaps Google Sheets mode rewrites with it; none in API mode, which never asks. */
  members: readonly Roadmap[]
  /** Whether a write found these roadmaps, not those confirmed (S8). */
  membersChanged: boolean
}

function inputOf(family: Family): FamilyInput {
  return { name: family.name, colour: family.colour }
}

/** `values` with a field in conflict as it was decided. */
function withDecided(
  values: FamilyInput,
  conflict: FamilyConflict,
  keep: "pending" | "current",
): FamilyInput {
  return conflict.field === "name"
    ? { ...values, name: conflict[keep] }
    : { ...values, colour: conflict[keep] }
}

/**
 * The side panel that renames or recolours a family (S3–S9), a step at a time
 * (`useChangeSteps`): its confirmation is asked again if the family's roadmaps changed
 * (S8). Nothing changed closes the panel.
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
  const {
    step,
    error,
    setError,
    titleRef,
    saveRef,
    confirm,
    proceed,
    backToEdit,
    backToFix,
    fail,
    review,
    decided,
  } = useChangeSteps<Asked, FamilyConflict>()

  /** The checked input's fields that differ from the base, or `null` when it has a problem. */
  const checkedChanges = (): Partial<FamilyInput> | null => {
    const input = check(values)
    return input === null ? null : changedFamilyFields(base, input)
  }

  const write = ({ changes, impact, members }: Asked) => {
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
              backToFix()
              refuse({ nameEn: "taken" })
              return
            case "refused":
              review(outcome.conflicts)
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
    if (admin === null) {
      const members = familyMembers(roadmaps, family.id)
      proceed(
        {
          changes,
          impact: membersImpact(members),
          members,
          membersChanged: false,
        },
        write,
      )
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
          proceed(
            { changes, impact, members: [], membersChanged: false },
            write,
          )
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
    setValues((current) => withDecided(current, conflict, keep))
    decided(conflict)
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
              step.at === "confirm"
                ? "roadmaps.sharedLists.confirm.title"
                : "roadmaps.sharedLists.changeTitle"
            }
            components={{ name: <ContentText value={family.name} /> }}
          />
        </DialogTitle>
      </DialogHeader>
      {step.at === "review" ? (
        <FamilyConflictReview
          conflicts={step.conflicts}
          bilingual={bilingual}
          onKeepMine={(conflict) => {
            decide(conflict, "pending")
          }}
          onUseTheirs={(conflict) => {
            decide(conflict, "current")
          }}
        />
      ) : step.at === "confirm" ? (
        <FamilyChangeConfirmation
          labelledBy={titleId}
          bilingual={bilingual}
          family={base}
          changes={step.asked.changes}
          impact={step.asked.impact}
          membersChanged={step.asked.membersChanged}
          busy={busy}
          available={available}
          onConfirm={() => {
            write(step.asked)
          }}
          onBack={backToEdit}
        />
      ) : (
        <FamilyForm
          labelledBy={titleId}
          bilingual={bilingual}
          values={values}
          problems={problems}
          focusRequest={focusRequest}
          submitLabel={t("roadmaps.sharedLists.save")}
          submitRef={saveRef}
          busy={busy}
          reading={usage.reading}
          available={available}
          notice={
            error && (
              <ListWriteFailed
                title={t("roadmaps.families.notice.failed.change")}
                subject="families"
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
