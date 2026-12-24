import { useTranslation } from "react-i18next"

import { activeEntries } from "@/domain/roadmap/active-entries"
import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import { localise, type LocalisedText } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  ROADMAP_CHOICE_FIELDS,
  type RoadmapChoiceField,
  roadmapValue,
  UNLISTED_FAMILY,
} from "@/domain/roadmap/roadmap-changes"
import { useLanguage } from "@/i18n"

import { useContent } from "../hooks/use-content"
import { useRoadmapLists } from "../hooks/use-roadmap-lists"
import { type ShownChoice, type ShownContent, unmarked } from "../shown-content"
import { sortCategories } from "../sort-categories"
import type { ChoiceOption } from "./choice-field"
import type { EditFormField } from "./edit-form"

/** A roadmap being edited, as read and as shown with its pending edits (STY-271 S2). */
interface EditedRoadmap {
  read: Roadmap
  shown: Roadmap
}

/**
 * A roadmap's family and category as chosen from the lists (STY-028): the lists, the
 * form fields choosing them, and the name a chosen value shows as. The lists are read
 * only once `needed`. The roadmap a form is for is `null` for one being added, which
 * has neither yet, so is offered no retired category (STY-271).
 */
export function useRoadmapChoices(needed: boolean) {
  const { t } = useTranslation()
  const language = useLanguage()
  const content = useContent()
  const { lists, reading, refetch } = useRoadmapLists(needed)

  /** How `value`, a family's or category's ID, shows by name; `""` is none. */
  const describe = (field: RoadmapChoiceField, value: string): ShownChoice => {
    const plain = (text: string) => ({ name: unmarked(text), retired: false })
    if (value === "") return plain(t(NONE[field]))
    if (value === UNLISTED_FAMILY) {
      return plain(t("roadmaps.lists.familyNotListed"))
    }
    const list: readonly (Family | Category)[] | null | undefined =
      field === "familyId" ? lists.families : lists.categories
    const entry = list?.find(({ id }) => id === value)
    return {
      name: entry ? content(entry.name) : null,
      retired:
        entry !== undefined && "retiredAt" in entry && entry.retiredAt !== null,
    }
  }

  /** A list's name as an option's label, and its `lang` where it is English in Welsh. */
  const labelOf = (name: LocalisedText) => {
    const { text, lang } = content(name)
    return { label: text, lang }
  }

  /** "No family", then the row's unlisted family, then the list in its order. */
  const familyOptions = (
    shown: Roadmap | null,
    families: readonly Family[],
  ): ChoiceOption[] => [
    { value: "", label: t("roadmaps.edit.noFamily"), colour: null },
    ...(shown?.familyNotListed && shown.family
      ? [
          {
            value: UNLISTED_FAMILY,
            label: t("roadmaps.edit.familyNotListed", {
              name: localise(shown.family, language),
            }),
            colour: shown.colour,
          },
        ]
      : []),
    ...families.map(({ id, name, colour }) => ({
      value: id,
      ...labelOf(name),
      colour,
    })),
  ]

  /**
   * A retired category as an option: one the shared draft holds can be kept, or chosen
   * again until another is saved; any other shows only while it is chosen, as a save
   * would refuse it. An option holds plain text alone, so its name can't be marked.
   */
  const retiredOption = (
    { id, name }: Category,
    { read }: EditedRoadmap,
  ): ChoiceOption => {
    const held = id === read.categoryId
    return {
      value: id,
      label: t("roadmaps.edit.categoryRetired", {
        name: localise(name, language),
      }),
      onlyWhileChosen: !held,
      hint: t(
        `roadmaps.edit.retiredHint.${held ? "keepCategory" : "replaceCategory"}`,
      ),
    }
  }

  /** The category shown, when the list doesn't hold it. */
  const missingCategoryOptions = (
    { read, shown }: EditedRoadmap,
    categories: readonly Category[],
  ): ChoiceOption[] => {
    const id = shown.categoryId
    if (id === null || categories.some((each) => each.id === id)) return []
    const name = nameAsRead({ read, shown }, "categoryId")
    if (name) return [{ value: id, ...labelOf(name) }]
    return [
      {
        value: id,
        label: t("roadmaps.edit.nameUnavailable"),
        onlyWhileChosen: true,
        hint: t("roadmaps.edit.retiredHint.unavailableCategory"),
      },
    ]
  }

  /** "No category", then one the list doesn't hold, then the list by name. */
  const categoryOptions = (
    edited: EditedRoadmap | null,
    categories: readonly Category[],
  ): ChoiceOption[] => [
    { value: "", label: t("roadmaps.edit.noCategory") },
    ...(edited ? missingCategoryOptions(edited, categories) : []),
    ...sortCategories(
      edited ? categories : activeEntries(categories),
      language,
    ).map((category) =>
      edited && category.retiredAt !== null
        ? retiredOption(category, edited)
        : { value: category.id, ...labelOf(category.name) },
    ),
  ]

  /** The options of `field`, once its list is read. */
  const optionsOf = (
    edited: EditedRoadmap | null,
    field: RoadmapChoiceField,
  ) =>
    field === "familyId"
      ? lists.families && familyOptions(edited?.shown ?? null, lists.families)
      : lists.categories && categoryOptions(edited, lists.categories)

  /** How `field` shows without its list: a spreadsheet may name one it gives no ID. */
  const withoutList = (
    edited: EditedRoadmap | null,
    field: RoadmapChoiceField,
  ): ShownContent => {
    const name = edited && nameAsRead(edited, field)
    if (name) return content(name)
    const chosen = valueOf(edited?.shown ?? null, field) !== ""
    return unmarked(t(chosen ? "roadmaps.edit.nameUnavailable" : NONE[field]))
  }

  /**
   * `field` of the form for `edited`: chosen from its list, held at its value while the
   * list is first read, or shown read-only while its list can't be read (S6).
   */
  const fieldOf = (
    edited: EditedRoadmap | null,
    field: RoadmapChoiceField,
  ): EditFormField<RoadmapChoiceField> => {
    const label = t(`roadmaps.edit.roadmapFields.${field}`)
    const options = optionsOf(edited, field)
    if (options) return { name: field, label, multiline: false, options }
    const { text, lang } = withoutList(edited, field)
    if (field === "familyId" ? reading.families : reading.categories) {
      return {
        name: field,
        label,
        multiline: false,
        options: [
          {
            value: valueOf(edited?.shown ?? null, field),
            label: text,
            lang,
            ...(field === "familyId" && {
              colour: edited?.shown.colour ?? null,
            }),
          },
        ],
        disabled: true,
      }
    }
    return {
      name: field,
      label,
      multiline: false,
      fixed: {
        text: <p lang={lang}>{text}</p>,
        notice: t(`roadmaps.edit.choiceUnavailable.${field}`),
      },
    }
  }

  /** The family and category fields of the form for `edited`, and their values. */
  const fields = (edited: EditedRoadmap | null) => ({
    fields: ROADMAP_CHOICE_FIELDS.map((field) => fieldOf(edited, field)),
    initial: Object.fromEntries(
      ROADMAP_CHOICE_FIELDS.map((field) => [
        field,
        valueOf(edited?.shown ?? null, field),
      ]),
    ) as Record<RoadmapChoiceField, string>,
  })

  return { lists, refetch, describe, fields }
}

/** What each field shows for none, by its message's key. */
const NONE = {
  familyId: "roadmaps.edit.noFamily",
  categoryId: "roadmaps.edit.noCategory",
} as const satisfies Record<RoadmapChoiceField, string>

/**
 * The name of `field`'s choice as read with the roadmap; `null` for one chosen since,
 * whose own name only its list has, as the roadmap shown still gives the one before it.
 */
function nameAsRead(
  { read, shown }: EditedRoadmap,
  field: RoadmapChoiceField,
): LocalisedText | null {
  if (valueOf(shown, field) !== valueOf(read, field)) return null
  return read[field === "familyId" ? "family" : "category"]
}

/** The ID `shown` has chosen for `field`; `""` for none, as a roadmap being added has. */
function valueOf(shown: Roadmap | null, field: RoadmapChoiceField): string {
  return shown ? roadmapValue(shown, field) : ""
}
