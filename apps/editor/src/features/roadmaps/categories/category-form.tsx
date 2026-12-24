import { useEffect, useId, useRef, type ReactNode, type Ref } from "react"
import { useTranslation } from "react-i18next"

import {
  LIST_NAME_MAX_LENGTH,
  type ListNameProblems,
} from "@/domain/roadmap/list-entry-name"
import type {
  ContentLanguage,
  LocalisedText,
} from "@/domain/roadmap/localised-text"

import { BilingualFieldset } from "../shared-lists/bilingual-fieldset"
import { ListEntryForm } from "../shared-lists/list-entry-form"

export interface CategoryFormProps {
  /** Whether it adds a category, so reinstating a retired one may do instead. */
  action: "add" | "change"
  labelledBy: string
  name: LocalisedText
  /** What the last attempt found wrong, each shown by its input. */
  problems: ListNameProblems
  /** An input to move focus to: each new request moves it once. */
  focusRequest: { field: ContentLanguage } | null
  submitLabel: string
  submitRef?: Ref<HTMLButtonElement>
  /** A write is under way, or the panel is sliding away. */
  busy: boolean
  /** Saving waits on a read, which Cancel still gives up. */
  reading?: boolean
  /** Why the last attempt failed, above the name. */
  notice: ReactNode
  onChange: (name: LocalisedText) => void
  onSubmit: () => void
}

/**
 * A category's name in English and, optionally, Welsh, in the side panel. Checks nothing
 * itself: the caller checks on submit and passes the problems back.
 */
export function CategoryForm({
  action,
  name,
  problems,
  focusRequest,
  busy,
  reading = false,
  notice,
  onChange,
  ...form
}: CategoryFormProps) {
  const { t } = useTranslation()
  const id = useId()
  const enRef = useRef<HTMLInputElement>(null)
  const cyRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (focusRequest === null) return
    const ref = focusRequest.field === "en" ? enRef : cyRef
    ref.current?.focus()
  }, [focusRequest])

  const errorFor = (language: ContentLanguage) => {
    const problem = problems[language]
    switch (problem) {
      case undefined:
        return undefined
      case "too-long":
        return t("roadmaps.edit.tooLong", { max: LIST_NAME_MAX_LENGTH })
      case "taken":
        return t("roadmaps.families.categories.taken")
      case "taken-by-retired":
        return t(`roadmaps.families.categories.takenByRetired.${action}`)
      default:
        return t(`roadmaps.sharedLists.errors.${problem}`)
    }
  }

  return (
    <ListEntryForm busy={busy} reading={reading} {...form}>
      {notice}
      <BilingualFieldset
        id={id}
        legend={t("roadmaps.sharedLists.name")}
        value={name}
        errors={{ en: errorFor("en"), cy: errorFor("cy") }}
        refs={{ en: enRef, cy: cyRef }}
        // What is being saved stays what the form shows.
        readOnly={busy || reading}
        onChange={onChange}
      />
    </ListEntryForm>
  )
}
