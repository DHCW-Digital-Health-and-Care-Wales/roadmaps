import { useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { Category } from "@/domain/roadmap/category"
import { toAppError, type AppError } from "@/lib/errors"

import { categoryListQueryOptions } from "../hooks/roadmap-queries"
import { useAddCategory } from "../hooks/use-category-changes"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys } from "../roadmap-scope"
import {
  ListLimitReached,
  ListWriteFailed,
  type ListNotice,
} from "../shared-lists/list-notices"
import { useListSinceWrite } from "../shared-lists/use-list-since-write"
import { CategoryForm } from "./category-form"
import { useCategoryNameCheck } from "./use-category-name-check"

export interface AddCategoryFormProps {
  /** The categories as cached, whose names a new one must not match. */
  categories: readonly Category[]
  /** A write is under way, or the panel is sliding away. */
  busy: boolean
  /** Closes the panel, with what the write did, if anything. */
  onDone: (notice: ListNotice | null) => void
}

/**
 * The side panel's form that adds a category (STY-245 S1). Refused, it stays open with
 * what was typed, saying why.
 */
export function AddCategoryForm({
  categories,
  busy,
  onDone,
}: AddCategoryFormProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const add = useAddCategory()
  const markWriteStart = useListSinceWrite(
    categoryListQueryOptions(useRoadmapRepository(), useRoadmapKeys()),
  )
  const { problems, focusRequest, check, refuseTaken } =
    useCategoryNameCheck(categories)
  const [name, setName] = useState({ en: "", cy: "" })
  const [error, setError] = useState<AppError | null>(null)
  const [limitReached, setLimitReached] = useState(false)

  const submit = () => {
    const checked = check(name)
    if (checked === null) return
    setError(null)
    setLimitReached(false)
    const listSince = markWriteStart()
    add.mutate(checked, {
      onSuccess: (outcome) => {
        switch (outcome.status) {
          case "saved":
            onDone({ kind: "added", name: outcome.category.name })
            return
          case "unconfirmed":
            // The app is held, saying the category may have been saved (DEF-015).
            onDone(null)
            return
          case "name-taken":
            refuseTaken(checked, listSince())
            return
          case "limit-reached":
            setLimitReached(true)
            return
        }
      },
      onError: (cause) => {
        setError(toAppError(cause))
      },
    })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle id={titleId}>
          {t("roadmaps.families.categories.add")}
        </DialogTitle>
      </DialogHeader>
      <CategoryForm
        action="add"
        labelledBy={titleId}
        name={name}
        problems={problems}
        focusRequest={focusRequest}
        submitLabel={t("roadmaps.families.categories.submit")}
        busy={busy}
        notice={
          <>
            {error && (
              <ListWriteFailed
                title={t("roadmaps.families.categories.failed.add")}
                subject="categories"
                error={error}
                onDismiss={() => {
                  setError(null)
                }}
              />
            )}
            {limitReached && (
              <ListLimitReached
                title={t("roadmaps.families.categories.limitReached.title")}
                description={t(
                  "roadmaps.families.categories.limitReached.description",
                )}
                onDismiss={() => {
                  setLimitReached(false)
                }}
              />
            )}
          </>
        }
        onChange={setName}
        onSubmit={submit}
      />
    </>
  )
}
