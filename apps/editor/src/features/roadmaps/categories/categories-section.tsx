import { PlusIcon } from "lucide-react"
import { use } from "react"
import { useTranslation } from "react-i18next"

import { SidePanel } from "@/components/layout/side-panel"
import { Button } from "@/components/ui/button"
import type { Category } from "@/domain/roadmap/category"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"

import { useListWriting } from "../hooks/use-list-write"
import { useListsAdminRepository } from "../lists-admin-repository-context"
import { RoadmapScopeContext } from "../roadmap-scope"
import {
  ListOutcomeNotice,
  type ListNotice,
} from "../shared-lists/list-notices"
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
  } = useListPanel<Editing, ListNotice>({
    writing,
    openerId: (editing) =>
      editing.kind === "add" ? ADD_ID : changeId(editing.category),
  })
  const listed = categories ?? []
  const editable = admin !== null && mayEdit

  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <h2
            id={HEADING_ID}
            ref={headingRef}
            tabIndex={-1}
            className="text-heading-l outline-none focus-visible:focus-ring"
          >
            {t("roadmaps.families.categories.heading")}
          </h2>
          {!editable && (
            <p className="text-muted-foreground">
              {admin === null
                ? t("roadmaps.families.categories.description")
                : t("roadmaps.families.categories.readOnly")}
            </p>
          )}
        </div>
        {editable && (
          <Button
            id={ADD_ID}
            variant="secondary"
            disabled={writing}
            onClick={() => {
              start({ kind: "add" })
            }}
          >
            <PlusIcon data-icon="inline-start" aria-hidden="true" />
            {t("roadmaps.families.categories.add")}
          </Button>
        )}
      </div>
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
