import { use } from "react"
import { useTranslation } from "react-i18next"

import { SidePanel } from "@/components/layout/side-panel"
import type { Organisation } from "@/domain/roadmap/organisation"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"

import { FieldName } from "../components/field-name"
import { useListWriting } from "../hooks/use-list-write"
import { useListsAdminRepository } from "../lists-admin-repository-context"
import { RoadmapScopeContext } from "../roadmap-scope"
import { ListOutcomeNotice } from "../shared-lists/list-notices"
import { ListSectionHeader } from "../shared-lists/list-section-header"
import { useListPanel } from "../shared-lists/use-list-panel"
import { AddOrganisationForm } from "./add-organisation-form"
import { OrganisationList } from "./organisation-list"

const HEADING_ID = "organisations-heading"
const ADD_ID = "organisations-add"

/**
 * The organisations an item can be for, in full, and, for a member who may edit the lists
 * in API mode, Add above them, which opens the side panel (STY-246). Anyone else sees them
 * read-only, with a note of who can change them; Google Sheets mode changes them for no one
 * (ADR-014). The API's repository decides that, as the permission is always given in Google
 * Sheets mode. A panel already open when a session check finds the role lost stays open,
 * with what was typed.
 */
export function OrganisationsSection({
  organisations,
}: {
  organisations: readonly Organisation[]
}) {
  const { t } = useTranslation()
  const tenantSlug = use(RoadmapScopeContext)
  const mayEdit = useTenantPermission(tenantSlug, "lists:edit")
  const admin = useListsAdminRepository(tenantSlug)
  const writing = useListWriting("organisation")
  const {
    editing,
    busy,
    notice,
    noticeRef,
    headingRef,
    start,
    close,
    dismissNotice,
    panel,
  } = useListPanel({ writing, openerId: () => ADD_ID })
  const editable = admin !== null && mayEdit
  const readOnlyNote =
    admin === null
      ? t("roadmaps.families.organisations.description")
      : t("roadmaps.families.organisations.readOnly")

  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col gap-4">
      <ListSectionHeader
        headingId={HEADING_ID}
        headingRef={headingRef}
        heading={
          <FieldName field="organisations">
            {t("roadmaps.families.organisations.heading")}
          </FieldName>
        }
        note={editable ? null : readOnlyNote}
        add={
          editable
            ? {
                id: ADD_ID,
                label: t("roadmaps.families.organisations.add"),
                disabled: writing,
                onClick: () => {
                  start({})
                },
              }
            : null
        }
      />
      {organisations.length > 0 ? (
        <OrganisationList
          labelledBy={HEADING_ID}
          organisations={organisations}
        />
      ) : (
        <p>{t("roadmaps.families.organisations.none")}</p>
      )}
      {admin && (
        <SidePanel {...panel}>
          {editing && (
            <AddOrganisationForm
              key={editing.count}
              organisations={organisations}
              busy={busy}
              onDone={close}
            />
          )}
        </SidePanel>
      )}
      {notice && (
        <ListOutcomeNotice
          ref={noticeRef}
          notice={notice}
          onDismiss={dismissNotice}
        />
      )}
    </section>
  )
}
