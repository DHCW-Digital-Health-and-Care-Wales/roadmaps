import { useId, useRef, useState, type ReactNode } from "react"
import { Trans, useTranslation } from "react-i18next"

import {
  Alert,
  AlertContent,
  AlertDescription,
  type AlertVariant,
} from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import type { Lead } from "@/domain/assignments/roadmap-assignments"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  useLeadWrite,
  type LeadResult,
} from "@/features/assignments/use-lead-write"
import { useSessionAction } from "@/features/auth/session-action"
import { formatNameList } from "@/i18n/format-name-list"

import { ChangedTag } from "../editing/edit-controls"
import { usePendingChanges } from "../editing/pending-changes-context"
import { discardable } from "../editing/pending-changes-store"
import { useFailureMessages } from "../failure-messages"
import type { RoadmapLeads } from "../hooks/use-roadmap-leads"
import { ContentText } from "./content-text"
import { FormField } from "./form-field"
import { RoadmapsErrorState } from "./roadmaps-error-state"

export interface AssignedLeadsPanelProps {
  tenantSlug: string
  /** The roadmap as read, with what the member may do with it. */
  roadmap: Roadmap
  /** The roadmap as shown, pending edits applied. */
  shown: Roadmap
  /** The public product lead has a pending edit. */
  productLeadChanged: boolean
  /** How many of the roadmap's changes are pending in the tab. */
  pendingCount: number
  /** The roadmap's leads, which the person may manage. */
  leads: RoadmapLeads
  onClose: () => void
  /** "Edit product details" was chosen: the panel closes and the roadmap dialog opens. */
  onEditDetails: () => void
  /** The person unassigned themselves, losing any pending edits (D7). */
  onLeft: (discarded: boolean) => void
  finalFocus: () => HTMLElement | boolean
}

/** A lead to unassign, asked first, with the control pressed. */
interface Question {
  readonly lead: Lead
  readonly from: HTMLElement | null
}

/**
 * `Assigned leads` (STY-168 S2, D4 `3A2`, `3A5`, D10): a right-hand panel, a bottom sheet
 * on a phone, listing who can edit the roadmap, each change written as it is made. A
 * member who manages every roadmap's leads may assign any eligible member and unassign
 * any lead; a lead of the roadmap may add a co-lead and unassign only themselves, never
 * while a publish of their changes is under way. Each unassignment is asked first. Under
 * them, what the public site shows as the roadmap's product lead, which the leads never
 * change, with a way to edit it for a member who may. Pointer clicks outside never close
 * it, nor anything while a change is being made.
 */
export function AssignedLeadsPanel({
  tenantSlug,
  roadmap,
  shown,
  productLeadChanged,
  pendingCount,
  leads,
  onClose,
  onEditDetails,
  onLeft,
  finalFocus,
}: AssignedLeadsPanelProps) {
  const { t } = useTranslation()
  const failures = useFailureMessages()
  const write = useLeadWrite(tenantSlug, roadmap)
  const publishing = !discardable(usePendingChanges(), roadmap.id)
  const [chosen, setChosen] = useState("")
  const [result, setResult] = useState<Exclude<
    LeadResult,
    { kind: "left" }
  > | null>(null)
  const [question, setQuestion] = useState<Question | null>(null)
  const messageRef = useRef<HTMLDivElement>(null)
  const baseId = useId()
  const publishingHint = `${baseId}-publishing`

  const { manageAll, personId } = leads
  const current = leads.leads
  const assigned = new Set(current?.map((lead) => lead.personId))
  const candidates =
    leads.assignable?.filter((member) => !assigned.has(member.personId)) ?? []
  const candidate = candidates.find((member) => member.personId === chosen)

  const onResult = (next: LeadResult) => {
    if (next.kind === "left") {
      onLeft(next.discarded)
      return
    }
    setQuestion(null)
    setResult(next)
    if (next.kind === "assigned") setChosen("")
  }
  const assign = useSessionAction(() => {
    if (!candidate || write.busy) return
    setResult(null)
    write.submit({ kind: "assign", lead: candidate }, onResult)
  })
  const unassign = useSessionAction(() => {
    if (!question || write.busy) return
    setResult(null)
    write.submit({ kind: "unassign", lead: question.lead }, onResult)
  })

  const title = <ContentText value={shown.title} />
  return (
    <Dialog
      open
      disablePointerDismissal
      onOpenChange={(next) => {
        if (!next && !write.busy) onClose()
      }}
    >
      <DialogContent
        position="right"
        finalFocus={finalFocus}
        closeLabel={t("common.close")}
        closeDisabled={write.busy}
      >
        <DialogHeader>
          <DialogTitle>{t("roadmaps.assignedLeads.panel.title")}</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {title}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div ref={messageRef} tabIndex={-1} className="outline-none">
            {result && <ResultMessage result={result} failures={failures} />}
          </div>
          <section
            aria-labelledby={`${baseId}-leads`}
            className="flex flex-col gap-3"
          >
            <h3 id={`${baseId}-leads`} className="font-bold">
              {t("roadmaps.assignedLeads.panel.heading", {
                total: current?.length ?? 0,
              })}
            </h3>
            {current === undefined ? (
              leads.problem ? (
                <RoadmapsErrorState
                  variant="alert"
                  subject="assignments"
                  error={leads.problem}
                  onRetry={() => {
                    leads.refetch()
                  }}
                  retrying={leads.fetching}
                />
              ) : (
                <div role="status">
                  <span className="sr-only">{t("common.loading")}</span>
                  <Skeleton aria-hidden="true" className="h-16 w-full" />
                </div>
              )
            ) : current.length === 0 ? (
              <p>{t("roadmaps.assignedLeads.panel.none")}</p>
            ) : (
              <ul className="flex flex-col border-t">
                {current.map((lead) => (
                  <li
                    key={lead.personId}
                    className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b py-2"
                  >
                    <span className="wrap-anywhere">
                      {lead.personId === personId
                        ? t("roadmaps.assignedLeads.you", {
                            name: lead.displayName,
                          })
                        : lead.displayName}
                    </span>
                    <LeadControl
                      self={lead.personId === personId}
                      manageAll={manageAll}
                      name={lead.displayName}
                      busy={write.busy}
                      publishing={publishing}
                      publishingHint={publishingHint}
                      onUnassign={(from) => {
                        setQuestion({ lead, from })
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
            {publishing &&
              current?.some((lead) => lead.personId === personId) && (
                <p
                  id={publishingHint}
                  className="text-body-xs text-muted-foreground"
                >
                  {t("roadmaps.assignedLeads.panel.publishing")}
                </p>
              )}
            <p className="text-body-xs text-muted-foreground">
              {t(
                manageAll
                  ? "roadmaps.assignedLeads.panel.adminNote"
                  : "roadmaps.assignedLeads.panel.leadNote",
              )}
            </p>
          </section>
          {current !== undefined && leads.assignable && (
            <AssignForm
              manageAll={manageAll}
              candidates={candidates}
              noneEligible={leads.assignable.length === 0}
              chosen={chosen}
              busy={write.busy}
              onChoose={(personId) => {
                setChosen(personId)
                setResult(null)
              }}
              onAssign={assign}
            />
          )}
          <section
            aria-labelledby={`${baseId}-public`}
            className="mt-2 flex flex-col items-start gap-2 border-t pt-4"
          >
            <h3 id={`${baseId}-public`} className="font-bold">
              {t("roadmaps.assignedLeads.panel.publicHeading")}
            </h3>
            <p className="flex flex-wrap items-center gap-2 wrap-anywhere">
              {t("roadmaps.facts.productLead", {
                name: shown.productLead ?? t("roadmaps.assignedLeads.none"),
              })}
              {productLeadChanged && <ChangedTag />}
            </p>
            <p className="text-body-xs text-muted-foreground">
              {t("roadmaps.assignedLeads.panel.publicNote")}
            </p>
            {roadmap.canEdit && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={write.busy}
                onClick={onEditDetails}
              >
                {t("roadmaps.editDetails")}
              </Button>
            )}
          </section>
          {question && (
            <UnassignQuestion
              lead={question.lead}
              self={question.lead.personId === personId}
              title={shown.title}
              others={(current ?? []).filter(
                (lead) => lead.personId !== question.lead.personId,
              )}
              pendingCount={pendingCount}
              busy={write.busy}
              onConfirm={unassign}
              onClose={() => {
                setQuestion(null)
              }}
              finalFocus={() =>
                question.from?.isConnected
                  ? question.from
                  : (messageRef.current ?? true)
              }
            />
          )}
        </DialogBody>
        <DialogFooter>
          <DialogClose variant="default" disabled={write.busy}>
            {t("roadmaps.assignedLeads.panel.done")}
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** What a change came to: a confirmation, or why it didn't land, or may not have. */
function ResultMessage({
  result,
  failures,
}: {
  result: Exclude<LeadResult, { kind: "left" }>
  failures: ReturnType<typeof useFailureMessages>
}) {
  const { t } = useTranslation()
  let variant: AlertVariant
  let text: string
  if (result.kind !== "problem") {
    variant = "success"
    text = t(`roadmaps.assignedLeads.panel.${result.kind}`, {
      name: result.name,
    })
  } else {
    const { problem } = result
    variant = problem.kind === "failed" ? "destructive" : "warning"
    text =
      problem.kind === "failed"
        ? failures.write("leads", problem.error)
        : problem.kind === "notEligible"
          ? t("roadmaps.assignedLeads.panel.notEligible", {
              name: problem.name,
            })
          : t(`roadmaps.assignedLeads.panel.${problem.kind}`)
  }
  return (
    <Alert variant={variant} role={variant === "success" ? "status" : "alert"}>
      <AlertContent>
        <AlertDescription className="wrap-anywhere">{text}</AlertDescription>
      </AlertContent>
    </Alert>
  )
}

/**
 * What a lead's row offers: the person's own unassignment, any lead's to a member who
 * manages every roadmap's, and to a lead, beside another, only that they lead it too.
 */
function LeadControl({
  self,
  manageAll,
  name,
  busy,
  publishing,
  publishingHint,
  onUnassign,
}: {
  self: boolean
  manageAll: boolean
  name: string
  busy: boolean
  publishing: boolean
  publishingHint: string
  onUnassign: (from: HTMLElement) => void
}) {
  const { t } = useTranslation()
  if (self) {
    // Not while a publish of the person's changes is under way: they can't be discarded.
    return (
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={busy || publishing}
        focusableWhenDisabled
        aria-describedby={publishing ? publishingHint : undefined}
        onClick={(event) => {
          if (!publishing) onUnassign(event.currentTarget)
        }}
      >
        {t("roadmaps.assignedLeads.panel.unassignMyself")}
      </Button>
    )
  }
  if (!manageAll) {
    return (
      <span className="text-body-xs text-muted-foreground">
        {t("roadmaps.assignedLeads.panel.coLead")}
      </span>
    )
  }
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      disabled={busy}
      aria-label={t("roadmaps.assignedLeads.panel.unassignNamed", { name })}
      onClick={(event) => {
        onUnassign(event.currentTarget)
      }}
    >
      {t("roadmaps.assignedLeads.panel.unassign")}
    </Button>
  )
}

/**
 * Choosing a member to assign, or to add as a co-lead, from those who may be and aren't
 * yet: always from a neutral first choice, so nothing is assigned unchosen (D10). With
 * no one to choose, says why instead.
 */
function AssignForm({
  manageAll,
  candidates,
  noneEligible,
  chosen,
  busy,
  onChoose,
  onAssign,
}: {
  manageAll: boolean
  candidates: readonly Lead[]
  /** No member may be assigned at all, rather than all already are. */
  noneEligible: boolean
  chosen: string
  busy: boolean
  onChoose: (personId: string) => void
  onAssign: (from: HTMLElement | null) => void
}) {
  const { t } = useTranslation()
  const label = t(
    manageAll
      ? "roadmaps.assignedLeads.panel.assignLabel"
      : "roadmaps.assignedLeads.panel.addCoLeadLabel",
  )
  let body: ReactNode
  if (candidates.length === 0) {
    body = (
      <p>
        {t(
          noneEligible
            ? "roadmaps.assignedLeads.panel.noCandidates"
            : "roadmaps.assignedLeads.panel.allAssigned",
        )}
      </p>
    )
  } else {
    body = (
      <form
        noValidate
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          onAssign(event.nativeEvent.submitter)
        }}
      >
        <FormField
          id="assign-lead"
          label={label}
          hint={t("roadmaps.assignedLeads.panel.eligible")}
        >
          {(control) => (
            <NativeSelect
              {...control}
              value={chosen}
              disabled={busy}
              onChange={(event) => {
                onChoose(event.target.value)
              }}
            >
              <NativeSelectOption value="">
                {t("roadmaps.assignedLeads.panel.choose")}
              </NativeSelectOption>
              {candidates.map((member) => (
                <NativeSelectOption
                  key={member.personId}
                  value={member.personId}
                >
                  {member.displayName}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FormField>
        <Button
          type="submit"
          variant="secondary"
          disabled={busy || chosen === ""}
          aria-busy={busy}
        >
          {t(
            manageAll
              ? "roadmaps.assignedLeads.panel.assign"
              : "roadmaps.assignedLeads.panel.addCoLead",
          )}
        </Button>
      </form>
    )
  }
  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      {candidates.length === 0 && <h3 className="font-bold">{label}</h3>}
      {body}
    </section>
  )
}

/**
 * Unassigning a lead (`3B2`), or the person unassigning themselves (`3A3`, D2): what it
 * ends, any pending edits of theirs it discards, and who leads the roadmap after it, or
 * that no one will (D4). Cancel takes focus; the destructive action is the only solid red
 * on the page. Neither closes while the change is being made.
 */
function UnassignQuestion({
  lead,
  self,
  title,
  others,
  pendingCount,
  busy,
  onConfirm,
  onClose,
  finalFocus,
}: {
  lead: Lead
  self: boolean
  title: LocalisedText
  /** The leads who stay. */
  others: readonly Lead[]
  pendingCount: number
  busy: boolean
  onConfirm: (from: HTMLElement | null) => void
  onClose: () => void
  finalFocus: () => HTMLElement | boolean
}) {
  const { t } = useTranslation()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const name = lead.displayName
  const components = { title: <ContentText value={title} /> }
  const discards = self && pendingCount > 0
  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
    >
      <AlertDialogContent initialFocus={cancelRef} finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            <Trans
              i18nKey={
                self
                  ? "roadmaps.assignedLeads.unassign.titleSelf"
                  : "roadmaps.assignedLeads.unassign.title"
              }
              values={{ name }}
              components={components}
            />
          </AlertDialogTitle>
          <AlertDialogDescription className="flex flex-col gap-2">
            <span>
              {t(
                self
                  ? "roadmaps.assignedLeads.unassign.descriptionSelf"
                  : "roadmaps.assignedLeads.unassign.description",
              )}
            </span>
            {discards && (
              <span>
                {t("roadmaps.assignedLeads.unassign.discards", {
                  count: pendingCount,
                })}
              </span>
            )}
            <span className="wrap-anywhere">
              {others.length === 0
                ? t("roadmaps.assignedLeads.unassign.lastLead")
                : t("roadmaps.assignedLeads.unassign.remains", {
                    count: others.length,
                    // Every lead who stays, as the panel names them all.
                    names: formatNameList(
                      others.map((other) => other.displayName),
                      t,
                      { max: others.length },
                    ),
                  })}
            </span>
            {!self && (
              <span className="wrap-anywhere">
                {t("roadmaps.assignedLeads.unassign.again", { name })}
              </span>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            variant="destructive"
            disabled={busy}
            aria-busy={busy}
            onClick={(event) => {
              onConfirm(event.currentTarget)
            }}
          >
            {self
              ? t(
                  discards
                    ? "roadmaps.assignedLeads.unassign.confirmSelfDiscarding"
                    : "roadmaps.assignedLeads.unassign.confirmSelf",
                )
              : t("roadmaps.assignedLeads.unassign.confirm", { name })}
          </Button>
          <AlertDialogCancel ref={cancelRef} disabled={busy}>
            {t("common.cancel")}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
