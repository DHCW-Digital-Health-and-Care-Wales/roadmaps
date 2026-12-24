import { use } from "react"
import { useTranslation } from "react-i18next"

import { SidePanel } from "@/components/layout/side-panel"
import type { Organisation } from "@/domain/roadmap/organisation"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"

import { FieldName } from "../components/field-name"
import { useListWriting } from "../hooks/use-list-write"
import { useListsAdminRepository } from "../lists-admin-repository-context"
import { RoadmapScopeContext } from "../roadmap-scope"
import type { EntryAction } from "../shared-lists/list-entry-buttons"
import { ListOutcomeNotice } from "../shared-lists/list-notices"
import { ListSectionHeader } from "../shared-lists/list-section-header"
import { useListPanel } from "../shared-lists/use-list-panel"
import { useListView } from "../shared-lists/use-list-view"
import { AddOrganisationForm } from "./add-organisation-form"
import { ChangeOrganisationForm } from "./change-organisation-form"
import {
  ReinstateOrganisationDialog,
  RetireOrganisationDialog,
} from "./organisation-retirement-dialogs"
import { OrganisationList } from "./organisation-list"

const HEADING_ID = "organisations-heading"
const ADD_ID = "organisations-add"

/** What the side panel adds or changes, or a dialog retires or reinstates. */
type Editing =
  { kind: "add" } | { kind: EntryAction; organisation: Organisation }

function buttonId(action: EntryAction, { id }: Organisation): string {
  return `organisation-${action}-${id}`
}

/**
 * The active organisations in full or, once any is retired, a choice of those or the
 * retired (STY-247). A member who may edit the lists in API mode has Add above them and
 * Change by each active one, either opening the side panel (STY-246, STY-275), with
 * Retire, and Reinstate by each retired one, either asking first in a dialog. Anyone else
 * sees them read-only, with a note of who can change them; Google Sheets mode changes them
 * for no one (ADR-014). The API's repository decides that, as the permission is always given
 * in Google Sheets mode. A panel already open when a session check finds the role lost stays
 * open, with what was typed.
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
    open,
    busy,
    headingRef,
    start,
    close,
    outcomeNotice,
    panel,
    dialog,
  } = useListPanel<Editing>({
    writing,
    openerId: (editing) =>
      editing.kind === "add"
        ? ADD_ID
        : buttonId(editing.kind, editing.organisation),
  })
  const { setView, shown, offered, filter } = useListView(organisations)
  const editable = admin !== null && mayEdit
  const readOnlyNote =
    admin === null
      ? t("roadmaps.families.organisations.description")
      : t("roadmaps.families.organisations.readOnly")
  // The other kinds have dialogs of their own.
  const inPanel = editing?.kind === "add" || editing?.kind === "change"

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
        filter={
          filter && {
            ...filter,
            retiredNote: t("roadmaps.families.organisations.retiredNote"),
          }
        }
        add={
          editable
            ? {
                id: ADD_ID,
                label: t("roadmaps.families.organisations.add"),
                disabled: writing,
                onClick: () => {
                  start({ kind: "add" })
                },
              }
            : null
        }
      />
      {shown.length > 0 ? (
        <OrganisationList
          labelledBy={HEADING_ID}
          organisations={shown}
          actions={
            editable
              ? {
                  offered,
                  idOf: buttonId,
                  disabled: writing,
                  onPress: (kind, organisation) => {
                    start({ kind, organisation })
                  },
                }
              : null
          }
        />
      ) : (
        <p>{t("roadmaps.families.organisations.none")}</p>
      )}
      {admin && (
        <SidePanel {...panel} open={open && inPanel}>
          {editing?.kind === "add" && (
            <AddOrganisationForm
              key={editing.count}
              organisations={organisations}
              busy={busy}
              onDone={(notice) => {
                // Where the new one is.
                if (notice?.kind === "added") setView("active")
                close(notice)
              }}
            />
          )}
          {editing?.kind === "change" && (
            <ChangeOrganisationForm
              key={editing.count}
              organisation={editing.organisation}
              organisations={organisations}
              admin={admin}
              open={open}
              busy={busy}
              onDone={close}
            />
          )}
        </SidePanel>
      )}
      {admin && editing?.kind === "retire" && (
        <RetireOrganisationDialog
          key={editing.count}
          {...dialog}
          organisation={editing.organisation}
          admin={admin}
        />
      )}
      {admin && editing?.kind === "reinstate" && (
        <ReinstateOrganisationDialog
          key={editing.count}
          {...dialog}
          organisation={editing.organisation}
        />
      )}
      {outcomeNotice && <ListOutcomeNotice {...outcomeNotice} />}
    </section>
  )
}
