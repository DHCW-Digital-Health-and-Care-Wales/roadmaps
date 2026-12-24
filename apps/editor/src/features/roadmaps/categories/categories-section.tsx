import { use } from "react"
import { useTranslation } from "react-i18next"

import { SidePanel } from "@/components/layout/side-panel"
import type { Category } from "@/domain/roadmap/category"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"

import { useListWriting } from "../hooks/use-list-write"
import { useListsAdminRepository } from "../lists-admin-repository-context"
import { RoadmapScopeContext } from "../roadmap-scope"
import { ListOutcomeNotice } from "../shared-lists/list-notices"
import { ListSectionHeader } from "../shared-lists/list-section-header"
import { useListPanel } from "../shared-lists/use-list-panel"
import { AddCategoryForm } from "./add-category-form"
import { CategoriesTable } from "./categories-table"
import { ChangeCategoryForm } from "./change-category-form"

const HEADING_ID = "categories-heading"
const ADD_ID = "categories-add"

/** What the side panel adds or changes. */
type Editing = { kind: "add" } | { kind: "change"; category: Category }

function changeId(category: Category): string {
  return `category-change-${category.id}`
}

/**
 * The categories in a table and, for a member who may edit the lists in API mode, Change
 * by each and Add above them, either opening the side panel (STY-245). Anyone else sees
 * them read-only, with a note of who can change them; Google Sheets mode changes them for
 * no one (ADR-013). The API's repository decides that, as the permission is always given
 * in Google Sheets mode. A panel already open when a session check finds the role lost
 * stays open, with what was typed.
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
    notice,
    noticeRef,
    headingRef,
    start,
    close,
    dismissNotice,
    panel,
  } = useListPanel<Editing>({
    writing,
    openerId: (editing) =>
      editing.kind === "add" ? ADD_ID : changeId(editing.category),
  })
  const listed = categories ?? []
  const editable = admin !== null && mayEdit
  const readOnlyNote =
    admin === null
      ? t("roadmaps.families.categories.description")
      : t("roadmaps.families.categories.readOnly")

  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col gap-4">
      <ListSectionHeader
        headingId={HEADING_ID}
        headingRef={headingRef}
        heading={t("roadmaps.families.categories.heading")}
        note={editable ? null : readOnlyNote}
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
      {listed.length > 0 ? (
        <CategoriesTable
          labelledBy={HEADING_ID}
          categories={listed}
          change={
            editable
              ? {
                  idOf: changeId,
                  disabled: writing,
                  onChange: (category) => {
                    start({ kind: "change", category })
                  },
                }
              : null
          }
        />
      ) : (
        <p>{t("roadmaps.families.categories.none")}</p>
      )}
      {admin && (
        <SidePanel {...panel}>
          {editing?.kind === "add" && (
            <AddCategoryForm
              key={editing.count}
              categories={listed}
              busy={busy}
              onDone={close}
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
      {notice && (
        <ListOutcomeNotice
          ref={noticeRef}
          notice={notice}
          gone={t("roadmaps.families.categories.gone")}
          onDismiss={dismissNotice}
        />
      )}
    </section>
  )
}
