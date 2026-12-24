import { use } from "react"
import { useTranslation } from "react-i18next"

import { SidePanel } from "@/components/layout/side-panel"
import type { Category } from "@/domain/roadmap/category"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"

import { useListWriting } from "../hooks/use-list-write"
import { useListsAdminRepository } from "../lists-admin-repository-context"
import { RoadmapScopeContext } from "../roadmap-scope"
import type { EntryAction } from "../shared-lists/list-entry-buttons"
import { ListOutcomeNotice } from "../shared-lists/list-notices"
import { ListSectionHeader } from "../shared-lists/list-section-header"
import { useListPanel } from "../shared-lists/use-list-panel"
import { useListView } from "../shared-lists/use-list-view"
import { AddCategoryForm } from "./add-category-form"
import { CategoriesTable } from "./categories-table"
import { ChangeCategoryForm } from "./change-category-form"
import {
  ReinstateCategoryDialog,
  RetireCategoryDialog,
} from "./category-retirement-dialogs"

const HEADING_ID = "categories-heading"
const ADD_ID = "categories-add"

/** What the side panel adds or changes, or a dialog retires or reinstates. */
type Editing = { kind: "add" } | { kind: EntryAction; category: Category }

function buttonId(action: EntryAction, { id }: Category): string {
  return `category-${action}-${id}`
}

/**
 * The active categories in a table or, once any is retired, a choice of those or the
 * retired (STY-247). A member who may edit the lists in API mode has Add above them and
 * Change by each active one, either opening the side panel (STY-245), with Retire, and
 * Reinstate by each retired one, either asking first in a dialog. Anyone else sees them
 * read-only, with a note of who can change them; Google Sheets mode changes them for no
 * one (ADR-013). The API's repository decides that, as the permission is always given in
 * Google Sheets mode. A panel already open when a session check finds the role lost stays
 * open, with what was typed.
 */
export function CategoriesSection({
  categories,
}: {
  /** `null` without a usable category list, which API mode always has. */
  categories: readonly Category[] | null
}) {
  const { t } = useTranslation()
  const tenantSlug = use(RoadmapScopeContext)
  const mayEdit = useTenantPermission(tenantSlug, "lists:edit")
  const admin = useListsAdminRepository(tenantSlug)
  const writing = useListWriting("category")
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
        : buttonId(editing.kind, editing.category),
  })
  const listed = categories ?? []
  const { setView, shown, offered, filter } = useListView(listed)
  const editable = admin !== null && mayEdit
  const readOnlyNote =
    admin === null
      ? t("roadmaps.families.categories.description")
      : t("roadmaps.families.categories.readOnly")
  // The other kinds have dialogs of their own.
  const inPanel = editing?.kind === "add" || editing?.kind === "change"

  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col gap-4">
      <ListSectionHeader
        headingId={HEADING_ID}
        headingRef={headingRef}
        heading={t("roadmaps.families.categories.heading")}
        note={editable ? null : readOnlyNote}
        filter={
          filter && {
            ...filter,
            retiredNote: t("roadmaps.families.categories.retiredNote"),
          }
        }
        add={
          editable
            ? {
                id: ADD_ID,
                label: t("roadmaps.families.categories.add"),
                disabled: writing,
                onClick: () => {
                  start({ kind: "add" })
                },
              }
            : null
        }
      />
      {shown.length > 0 ? (
        <CategoriesTable
          labelledBy={HEADING_ID}
          categories={shown}
          actions={
            editable
              ? {
                  offered,
                  idOf: buttonId,
                  disabled: writing,
                  onPress: (kind, category) => {
                    start({ kind, category })
                  },
                }
              : null
          }
        />
      ) : (
        <p>{t("roadmaps.families.categories.none")}</p>
      )}
      {admin && (
        <SidePanel {...panel} open={open && inPanel}>
          {editing?.kind === "add" && (
            <AddCategoryForm
              key={editing.count}
              categories={listed}
              busy={busy}
              onDone={(notice) => {
                // Where the new one is.
                if (notice?.kind === "added") setView("active")
                close(notice)
              }}
            />
          )}
          {editing?.kind === "change" && (
            <ChangeCategoryForm
              key={editing.count}
              category={editing.category}
              categories={listed}
              admin={admin}
              open={open}
              busy={busy}
              onDone={close}
            />
          )}
        </SidePanel>
      )}
      {admin && editing?.kind === "retire" && (
        <RetireCategoryDialog
          key={editing.count}
          {...dialog}
          category={editing.category}
          admin={admin}
        />
      )}
      {admin && editing?.kind === "reinstate" && (
        <ReinstateCategoryDialog
          key={editing.count}
          {...dialog}
          category={editing.category}
        />
      )}
      {outcomeNotice && <ListOutcomeNotice {...outcomeNotice} />}
    </section>
  )
}
