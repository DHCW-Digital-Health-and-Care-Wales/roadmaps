import { useId, useState } from "react"
import { useTranslation } from "react-i18next"

import type { Organisation } from "@/domain/roadmap/organisation"
import {
  abbreviationField,
  changesOrganisation,
  organisationInputOf,
  organisationRebasedOn,
  shortNameListed,
  type OrganisationConflict,
  type OrganisationInput,
} from "@/domain/roadmap/organisation-changes"
import type { TenantListsAdminRepository } from "@/domain/roadmap/tenant-lists-admin-repository"
import { toAppError } from "@/lib/errors"

import { organisationListQueryOptions } from "../hooks/roadmap-queries"
import { useChangeOrganisation } from "../hooks/use-organisation-changes"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys } from "../roadmap-scope"
import {
  changedNotice,
  notFoundNotice,
  type ChangeImpact,
} from "../shared-lists/change-impact"
import { ListChangeHeader } from "../shared-lists/list-change-header"
import { ListWriteFailed, type ListNotice } from "../shared-lists/list-notices"
import { useChangeSteps } from "../shared-lists/use-change-steps"
import { useListReadBack } from "../shared-lists/use-list-read-back"
import { useUsageImpact } from "../shared-lists/use-usage-impact"
import { OrganisationChangeConfirmation } from "./organisation-change-confirmation"
import { OrganisationConflictReview } from "./organisation-conflict-review"
import { OrganisationForm } from "./organisation-form"
import { useOrganisationInputCheck } from "./use-organisation-input-check"

export interface ChangeOrganisationFormProps {
  /** The organisation as cached when the form opened: the base its change is checked against. */
  organisation: Organisation
  /** The organisations as cached, which its new name and abbreviation must not match. */
  organisations: readonly Organisation[]
  /** Reads what uses the organisation. */
  admin: TenantListsAdminRepository
  /** Whether the panel is open, rather than sliding away. */
  open: boolean
  /** A write is under way, or the panel is sliding away. */
  busy: boolean
  /** Closes the panel, with what the write did, if anything. */
  onDone: (notice: ListNotice | null) => void
}

/** What the organisation is to hold, and the roadmaps it is confirmed against. */
interface Asked {
  input: OrganisationInput
  impact: ChangeImpact
}

/**
 * The side panel that changes an organisation (STY-275 S2), a step at a time
 * (`useChangeSteps`), reading what uses it before it saves. Nothing changed closes the
 * panel.
 */
export function ChangeOrganisationForm({
  organisation,
  organisations,
  admin,
  open,
  busy,
  onDone,
}: ChangeOrganisationFormProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const change = useChangeOrganisation()
  const organisationList = organisationListQueryOptions(
    useRoadmapRepository(),
    useRoadmapKeys(),
  )
  const usage = useUsageImpact(open)
  const [base, setBase] = useState(organisation)
  const startReadBack = useListReadBack<Organisation>(organisationList.queryKey)
  const { problems, focusRequest, check, refuseTaken } =
    useOrganisationInputCheck(organisations, base)
  const [values, setValues] = useState(() => organisationInputOf(organisation))
  const {
    step,
    error,
    setError,
    titleRef,
    saveRef,
    proceed,
    backToEdit,
    backToFix,
    fail,
    review,
    decided,
  } = useChangeSteps<Asked, OrganisationConflict>()

  const write = ({ input, impact }: Asked) => {
    const readBack = startReadBack()
    change.mutate(
      { organisation: base, input },
      {
        onSuccess: (outcome) => {
          switch (outcome.status) {
            case "saved":
              onDone(changedNotice(impact, outcome.organisation.name))
              return
            case "organisation-not-found":
              onDone(
                notFoundNotice("organisations", organisation.id, readBack()),
              )
              return
            case "name-taken":
              backToFix()
              refuseTaken("nameEn", input, readBack())
              return
            case "abbreviation-taken": {
              const field = abbreviationField(
                outcome.language,
                input.abbreviation,
              )
              backToFix()
              refuseTaken(field, input, readBack())
              return
            }
            case "refused":
              review(outcome.conflicts)
              return
            case "unconfirmed":
              // The app is held, saying the organisation may have been saved (DEF-015).
              onDone(null)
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
    const input = check(values)
    if (input === null) return
    if (!changesOrganisation({ organisation: base, input })) {
      onDone(null)
      return
    }
    setError(null)
    void usage.read(
      {
        entryId: organisation.id,
        list: organisationList,
        readUsage: (options) =>
          admin.getOrganisationUsage(organisation.id, options),
      },
      {
        onRead: (impact) => {
          proceed({ input, impact }, write)
        },
        onGone: () => {
          onDone(notFoundNotice("organisations", organisation.id, null))
        },
        onError: fail,
      },
    )
  }

  const decide = (
    conflict: OrganisationConflict,
    keep: "pending" | "current",
  ) => {
    setBase((current) => organisationRebasedOn(current, conflict))
    setValues((current) => ({ ...current, [conflict.field]: conflict[keep] }))
    decided(conflict)
  }

  return (
    <>
      <ListChangeHeader
        titleId={titleId}
        titleRef={titleRef}
        name={base.name}
        confirming={step.at === "confirm"}
      />
      {step.at === "review" ? (
        <OrganisationConflictReview
          conflicts={step.conflicts}
          onDecide={decide}
        />
      ) : step.at === "confirm" ? (
        <OrganisationChangeConfirmation
          labelledBy={titleId}
          edit={{ organisation: base, input: step.asked.input }}
          impact={step.asked.impact}
          busy={busy}
          onConfirm={() => {
            write(step.asked)
          }}
          onBack={backToEdit}
        />
      ) : (
        <OrganisationForm
          action="change"
          labelledBy={titleId}
          values={values}
          problems={problems}
          focusRequest={focusRequest}
          shortNameShared={shortNameListed(
            values,
            organisations,
            organisation.id,
          )}
          submitLabel={t("roadmaps.sharedLists.save")}
          submitRef={saveRef}
          busy={busy}
          reading={usage.reading}
          notice={
            error && (
              <ListWriteFailed
                title={t("roadmaps.families.organisations.failed.change")}
                subject="organisations"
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
