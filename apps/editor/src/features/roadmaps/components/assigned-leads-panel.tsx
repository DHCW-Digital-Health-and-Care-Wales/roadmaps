import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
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
import { Skeleton } from "@/components/ui/skeleton"
import type { Lead } from "@/domain/assignments/roadmap-assignments"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  useLeadWrite,
  type LeadResult,
} from "@/features/assignments/use-lead-write"
import { useSessionAction } from "@/features/auth/session-action"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"

import { ChangedTag } from "../editing/edit-controls"
import { usePendingChanges } from "../editing/pending-changes-context"
import { discardable } from "../editing/pending-changes-store"
import { useFailureMessages } from "../failure-messages"
import type { RoadmapLeads } from "../hooks/use-roadmap-leads"
import { leadName } from "../lead-names"
import { AssignLeadForm } from "./assign-lead-form"
import { ContentText } from "./content-text"
import { RoadmapsErrorState } from "./roadmaps-error-state"
import { UnassignLeadQuestion } from "./unassign-lead-question"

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
  const write = useLeadWrite(tenantSlug, roadmap)
  const editsAny = useTenantPermission(tenantSlug, "roadmaps:edit-any")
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
  // A choice another change has since assigned, or made ineligible, is no choice.
  const candidate = candidates.find((member) => member.personId === chosen)

  // A change can take away the control that made it, once the leads are read again (the
  // last candidate assigned, or the lead unassigned): focus then goes to what it came to,
  // never left on the panel itself.
  useEffect(() => {
    const message = messageRef.current
    const active = document.activeElement
    if (
      result &&
      message &&
      (!active?.isConnected ||
        active === document.body ||
        active.getAttribute("role") === "dialog")
    )
      message.focus()
  }, [result, current, leads.assignable])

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
            <ResultMessage result={result} />
          </div>
          <section
            aria-labelledby={`${baseId}-leads`}
            className="flex flex-col gap-3"
          >
            <h3 id={`${baseId}-leads`} className="font-bold">
              {current === undefined
                ? t("roadmaps.assignedLeads.panel.headingUncounted")
                : t("roadmaps.assignedLeads.panel.heading", {
                    total: current.length,
                  })}
            </h3>
            {leads.problem && (
              // Over any leads still held from before, which may be out of date.
              <RoadmapsErrorState
                variant="alert"
                subject="assignments"
                error={leads.problem}
                onRetry={() => {
                  leads.refetch()
                }}
                retrying={leads.fetching}
              />
            )}
            {current === undefined ? (
              leads.problem ? null : (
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
                      {leadName(lead, personId, t)}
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
            <AssignLeadForm
              manageAll={manageAll}
              candidates={candidates}
              noneEligible={leads.assignable.length === 0}
              chosen={candidate ? chosen : ""}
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
            <UnassignLeadQuestion
              lead={question.lead}
              self={question.lead.personId === personId}
              editsAny={editsAny}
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

/**
 * What a change came to: a confirmation, in a polite live region kept in place so it is
 * heard while focus stays where it was, or, as an alert, why it didn't land, or may not
 * have.
 */
function ResultMessage({
  result,
}: {
  result: Exclude<LeadResult, { kind: "left" }> | null
}) {
  const { t } = useTranslation()
  const failures = useFailureMessages()
  let problem: ReactNode = null
  if (result?.kind === "problem") {
    const { problem: why } = result
    problem = (
      <Alert variant={why.kind === "failed" ? "destructive" : "warning"}>
        <AlertContent>
          <AlertDescription className="wrap-anywhere">
            {why.kind === "failed"
              ? failures.write("leads", why.error)
              : why.kind === "notEligible"
                ? t("roadmaps.assignedLeads.panel.notEligible", {
                    name: why.name,
                  })
                : t(`roadmaps.assignedLeads.panel.${why.kind}`)}
          </AlertDescription>
        </AlertContent>
      </Alert>
    )
  }
  return (
    <>
      {/* Live explicitly, so it stays heard while an unassignment's question hides the
          panel behind it. */}
      <div role="status" aria-live="polite">
        {result && result.kind !== "problem" && (
          <Alert variant="success" role="none">
            <AlertContent>
              <AlertDescription className="wrap-anywhere">
                {t(`roadmaps.assignedLeads.panel.${result.kind}`, {
                  name: result.name,
                })}
              </AlertDescription>
            </AlertContent>
          </Alert>
        )}
      </div>
      {problem}
    </>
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
