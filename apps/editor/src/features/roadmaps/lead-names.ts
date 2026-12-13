import type { TFunction } from "i18next"

import type { Lead } from "@/domain/assignments/roadmap-assignments"
import { formatNameList } from "@/i18n/format-name-list"

/** A lead's name, marked when it is the reader's: "Carys Evans (you)". */
export function leadName(
  lead: Lead,
  personId: string | null,
  t: TFunction,
): string {
  return lead.personId === personId
    ? t("roadmaps.assignedLeads.you", { name: lead.displayName })
    : lead.displayName
}

/**
 * A roadmap's leads by name, the reader marked, naming at most `max` of them and counting
 * the rest (`formatNameList`), or "None" for no leads.
 */
export function leadNames(
  leads: readonly Lead[],
  personId: string | null,
  t: TFunction,
  cap: { max: number },
): string {
  if (leads.length === 0) return t("roadmaps.assignedLeads.none")
  return formatNameList(
    leads.map((lead) => leadName(lead, personId, t)),
    t,
    cap,
  )
}
