import type { TFunction } from "i18next"
import { UsersIcon } from "lucide-react"
import { Trans, useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { Lead } from "@/domain/assignments/roadmap-assignments"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { formatNameList } from "@/i18n/format-name-list"

import type { RoadmapLeads } from "../hooks/use-roadmap-leads"
import { RoadmapsErrorState } from "./roadmaps-error-state"

/** The most leads named on the page; the rest are counted (STY-168 D9). */
const NAMED_LEADS = { max: 3 }

export interface AssignedLeadsProps {
  /** The roadmap as read, with what the member may do with it (STY-139). */
  roadmap: Roadmap
  leads: RoadmapLeads
  /**
   * "Manage leads" was pressed, with it, where focus returns: offered beside the leads to
   * a member who may manage them (STY-168 D4).
   */
  onManage: (from: HTMLElement) => void
}

/**
 * Under a roadmap's facts, who may edit it, apart from its public product lead (STY-180
 * S1, STY-168 D4, D9). To a member who may change the roadmap, its assigned leads, the
 * reader marked; to one who may not, a quiet line saying so, naming its leads and whom
 * to ask for access, as they may ask: a member who could lead it may ask its leads, a
 * Viewer only an admin. While the leads are read, a skeleton; a failed read is a
 * compact alert with Retry, and claims no leads. With no leads held and none being read
 * (a failed read, a session expired before the first, or Sheets mode, with none to
 * read), a member who may not change the roadmap reads the general line (STY-139 S3).
 * Once read, "Manage leads" follows them for a member who may manage them.
 */
export function AssignedLeads({
  roadmap,
  leads,
  onManage,
}: AssignedLeadsProps) {
  const { t } = useTranslation()
  if (!leads.available) return <GeneralReadOnly roadmap={roadmap} />

  return (
    <div
      role="group"
      aria-label={t("roadmaps.assignedLeads.group")}
      className="flex flex-col gap-3"
    >
      {leads.problem && (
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
      <LeadsState roadmap={roadmap} leads={leads} onManage={onManage} />
    </div>
  )
}

/** The leads as far as they are read. */
function LeadsState({ roadmap, leads, onManage }: AssignedLeadsProps) {
  const { t } = useTranslation()
  if (leads.loading) {
    return (
      <div role="status">
        <span className="sr-only">{t("common.loading")}</span>
        <Skeleton aria-hidden="true" className="h-4 w-72 max-w-full" />
      </div>
    )
  }
  if (leads.leads === undefined) return <GeneralReadOnly roadmap={roadmap} />
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="flex items-start gap-2 text-body-xs text-muted-foreground">
        <UsersIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span className="wrap-anywhere">
          {roadmap.canEdit ? (
            <EditorsLeads leads={leads.leads} personId={leads.personId} />
          ) : (
            <ViewOnly leads={leads.leads} mayLead={leads.mayLead} />
          )}
        </span>
      </p>
      {leads.canManageLeads && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={(event) => {
            onManage(event.currentTarget)
          }}
        >
          {t("roadmaps.assignedLeads.manage")}
        </Button>
      )}
    </div>
  )
}

/** The general line saying a roadmap is read-only, where it is. */
function GeneralReadOnly({ roadmap }: { roadmap: Roadmap }) {
  const { t } = useTranslation()
  if (roadmap.canEdit) return null
  return (
    <p className="text-body-xs text-muted-foreground">
      {t("roadmaps.readOnly")}
    </p>
  )
}

/** The leads of a roadmap the reader may change, the reader marked. */
function EditorsLeads({
  leads,
  personId,
}: {
  leads: readonly Lead[]
  personId: string | null
}) {
  const { t } = useTranslation()
  return (
    <>
      <span className="font-bold text-foreground">
        {t("roadmaps.assignedLeads.label")}
      </span>{" "}
      {leads.length === 0
        ? t("roadmaps.assignedLeads.none")
        : formatNameList(
            leads.map((lead) => nameOf(lead, personId, t)),
            t,
            NAMED_LEADS,
          )}
    </>
  )
}

/** A lead's name, marked when it is the reader's. */
function nameOf(lead: Lead, personId: string | null, t: TFunction) {
  return lead.personId === personId
    ? t("roadmaps.assignedLeads.you", { name: lead.displayName })
    : lead.displayName
}

/** Why the roadmap is read-only, naming its leads and whom to ask (STY-168 D9). */
function ViewOnly({
  leads,
  mayLead,
}: {
  leads: readonly Lead[]
  mayLead: boolean
}) {
  const { t } = useTranslation()
  const key =
    leads.length === 0
      ? "none"
      : !mayLead
        ? "viewer"
        : leads.length === 1
          ? "oneLead"
          : "leads"
  const names = formatNameList(
    leads.map((lead) => lead.displayName),
    t,
    NAMED_LEADS,
  )
  return (
    <Trans
      i18nKey={`roadmaps.assignedLeads.viewOnly.${key}`}
      components={{
        strong: <strong className="font-bold text-foreground" />,
        // The names as text, never read as markup.
        names: <Names text={names} />,
      }}
    />
  )
}

function Names({ text }: { text: string }) {
  return text
}
