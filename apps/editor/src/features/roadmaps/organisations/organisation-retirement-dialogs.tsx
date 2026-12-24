import type { Organisation } from "@/domain/roadmap/organisation"
import type { TenantListsAdminRepository } from "@/domain/roadmap/tenant-lists-admin-repository"

import { organisationListQueryOptions } from "../hooks/roadmap-queries"
import {
  useReinstateOrganisation,
  useRetireOrganisation,
} from "../hooks/use-organisation-changes"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys } from "../roadmap-scope"
import { RetireDialog } from "../shared-lists/retire-dialog"
import {
  ReinstateDialog,
  type RetirementDialogState,
} from "../shared-lists/retirement-dialog"

/** Asks before an organisation is retired, naming what uses it (STY-247 S1). */
export function RetireOrganisationDialog({
  organisation,
  admin,
  ...state
}: RetirementDialogState & {
  organisation: Organisation
  /** Reads what uses the organisation. */
  admin: TenantListsAdminRepository
}) {
  const listQuery = organisationListQueryOptions(
    useRoadmapRepository(),
    useRoadmapKeys(),
  )
  return (
    <RetireDialog
      {...state}
      list="organisations"
      entry={organisation}
      write={useRetireOrganisation()}
      listQuery={listQuery}
      readUsage={(options) =>
        admin.getOrganisationUsage(organisation.id, options)
      }
    />
  )
}

/** Asks before a retired organisation is reinstated (STY-247 S2). */
export function ReinstateOrganisationDialog({
  organisation,
  ...state
}: RetirementDialogState & { organisation: Organisation }) {
  return (
    <ReinstateDialog
      {...state}
      list="organisations"
      entry={organisation}
      write={useReinstateOrganisation()}
    />
  )
}
