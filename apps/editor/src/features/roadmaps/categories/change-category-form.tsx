import { useId, useState } from "react"
import { useTranslation } from "react-i18next"

import type { Category } from "@/domain/roadmap/category"
import {
  changesCategory,
  type CategoryConflict,
} from "@/domain/roadmap/category-changes"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import type { TenantListsAdminRepository } from "@/domain/roadmap/tenant-lists-admin-repository"
import { toAppError } from "@/lib/errors"

import { categoryListQueryOptions } from "../hooks/roadmap-queries"
import { useChangeCategory } from "../hooks/use-category-changes"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys } from "../roadmap-scope"
import {
  changedNotice,
  countOf,
  notFoundNotice,
  type ChangeImpact,
} from "../shared-lists/change-impact"
import { changedNames } from "../shared-lists/changed-names"
import { EntryNames } from "../shared-lists/entry-name"
import { ListChangeConfirmation } from "../shared-lists/list-change-confirmation"
import { ListChangeHeader } from "../shared-lists/list-change-header"
import { ListConflictReview } from "../shared-lists/list-conflict-review"
import { ListWriteFailed, type ListNotice } from "../shared-lists/list-notices"
import { useChangeSteps } from "../shared-lists/use-change-steps"
import { useListReadBack } from "../shared-lists/use-list-read-back"
import { useUsageImpact } from "../shared-lists/use-usage-impact"
import { CategoryForm } from "./category-form"
import { useCategoryNameCheck } from "./use-category-name-check"

export interface ChangeCategoryFormProps {
  /** The category as cached when the form opened: the base its change is checked against. */
  category: Category
  /** The categories as cached, whose names a new one must not match. */
  categories: readonly Category[]
  /** Reads what uses the category. */
  admin: TenantListsAdminRepository
  /** Whether the panel is open, rather than sliding away. */
  open: boolean
  /** A write is under way, or the panel is sliding away. */
  busy: boolean
  /** Closes the panel, with what the write did, if anything. */
  onDone: (notice: ListNotice | null) => void
}

/** A new name, and the roadmaps it is confirmed against. */
interface Asked {
  name: LocalisedText
  impact: ChangeImpact
}

/**
 * The side panel that renames a category (STY-245 S2), a step at a time
 * (`useChangeSteps`), reading what uses it before it saves. Nothing changed closes the
 * panel.
 */
export function ChangeCategoryForm({
  category,
  categories,
  admin,
  open,
  busy,
  onDone,
}: ChangeCategoryFormProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const change = useChangeCategory()
  const categoryList = categoryListQueryOptions(
    useRoadmapRepository(),
    useRoadmapKeys(),
  )
  const usage = useUsageImpact(open)
  const [base, setBase] = useState(category)
  const startReadBack = useListReadBack<Category>(categoryList.queryKey)
  const { problems, focusRequest, check, refuseTaken } = useCategoryNameCheck(
    categories,
    base,
  )
  const [name, setName] = useState(category.name)
  const {
    step,
    error,
    setError,
    titleRef,
    saveRef,
    proceed,
    backToEdit,
    backToFix,
    fail,
    review,
    decided,
  } = useChangeSteps<Asked, CategoryConflict>()

  const write = ({ name, impact }: Asked) => {
    const readBack = startReadBack()
    change.mutate(
      { category: base, name },
      {
        onSuccess: (outcome) => {
          switch (outcome.status) {
            case "saved":
              onDone(changedNotice(impact, outcome.category.name))
              return
            case "category-not-found":
              onDone(notFoundNotice("categories", category.id, readBack()))
              return
            case "name-taken":
              backToFix()
              refuseTaken(name, readBack())
              return
            case "refused":
              review([outcome.conflict])
              return
            case "unconfirmed":
              // The app is held, saying the category may have been saved (DEF-015).
              onDone(null)
              return
          }
        },
        onError: (cause) => {
          fail(toAppError(cause))
        },
      },
    )
  }

  const submit = () => {
    const checked = check(name)
    if (checked === null) return
    if (!changesCategory({ category: base, name: checked })) {
      onDone(null)
      return
    }
    setError(null)
    void usage.read(
      {
        entryId: category.id,
        list: categoryList,
        readUsage: (options) => admin.getCategoryUsage(category.id, options),
      },
      {
        onRead: (impact) => {
          proceed({ name: checked, impact }, write)
        },
        onGone: () => {
          onDone(notFoundNotice("categories", category.id, null))
        },
        onError: fail,
      },
    )
  }

  const decide = (conflict: CategoryConflict, keep: "pending" | "current") => {
    // Seen now, so what it is decided against: the API would refuse the old base again.
    setBase({ ...base, name: conflict.current })
    setName(conflict[keep])
    decided(conflict)
  }

  return (
    <>
      <ListChangeHeader
        titleId={titleId}
        titleRef={titleRef}
        name={base.name}
        confirming={step.at === "confirm"}
      />
      {step.at === "review" ? (
        <ListConflictReview
          title={t("roadmaps.families.categories.refused")}
          conflicts={step.conflicts.map((conflict) => ({
            key: "name",
            field: t("roadmaps.sharedLists.name"),
            yours: <EntryNames name={conflict.pending} />,
            theirs: <EntryNames name={conflict.current} />,
            onKeepMine: () => {
              decide(conflict, "pending")
            },
            onUseTheirs: () => {
              decide(conflict, "current")
            },
          }))}
        />
      ) : step.at === "confirm" ? (
        <ListChangeConfirmation
          labelledBy={titleId}
          changes={changedNames(base.name, step.asked.name)}
          impact={step.asked.impact}
          confirmLabel={t("roadmaps.families.categories.confirm")}
          busy={busy}
          onConfirm={() => {
            write(step.asked)
          }}
          onBack={backToEdit}
        >
          <p>
            {countOf(step.asked.impact.published) > 0
              ? t("roadmaps.sharedLists.confirm.publicApi")
              : t("roadmaps.families.categories.notPublic")}
          </p>
        </ListChangeConfirmation>
      ) : (
        <CategoryForm
          action="change"
          labelledBy={titleId}
          name={name}
          problems={problems}
          focusRequest={focusRequest}
          submitLabel={t("roadmaps.sharedLists.save")}
          submitRef={saveRef}
          busy={busy}
          reading={usage.reading}
          notice={
            error && (
              <ListWriteFailed
                title={t("roadmaps.families.categories.failed.change")}
                subject="categories"
                error={error}
                onDismiss={() => {
                  setError(null)
                }}
              />
            )
          }
          onChange={setName}
          onSubmit={submit}
        />
      )}
    </>
  )
}
