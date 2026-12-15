<script lang="ts">
  import { ROADMAP_MAX_LENGTH } from "@/domain/roadmap/field-length"
  import {
    ROADMAP_TEXT_FIELDS,
    roadmapValue,
    type RoadmapTextField,
  } from "@/domain/roadmap/roadmap-changes"
  import { useTranslation } from "@/i18n"
  import { localToday } from "@/lib/local-today"

  import EditForm from "../editing/edit-form.svelte"
  import { editFormFields } from "../editing/edit-form-fields"
  import { useRoadmapChoices } from "../editing/use-roadmap-choices.svelte.ts"
  import type { EditRoadmapFormProps } from "./dialog-types"

  /** Fields that hold paragraphs; the others are one line unless they already break. */
  const multilineRoadmapFields: ReadonlySet<RoadmapTextField> = new Set([
    "vision",
    "serviceDescription",
  ])

  /**
   * The roadmap dialog's editing form (STY-043): every field of what a roadmap is about
   * and no short name, which can't be changed. Its title, status, product lead, vision
   * and service description are typed (STY-025 S5), its family and category chosen from
   * the lists (STY-028), and the date it was last updated picked, none after today
   * (STY-036); typed text is held to the bounds the API's database sets (STY-155 S2).
   * Done writes nothing: the caller keeps the values pending.
   */
  const { labelledBy, roadmap, onDone }: EditRoadmapFormProps = $props()

  const translation = useTranslation()
  const choices = useRoadmapChoices(true)

  const text = $derived(
    editFormFields(
      ROADMAP_TEXT_FIELDS,
      (field) => roadmapValue(roadmap, field),
      (field) => translation.t(`roadmaps.edit.roadmapFields.${field}`),
      {
        multiline: multilineRoadmapFields,
        required: { title: "productNameRequired" },
        maxLength: ROADMAP_MAX_LENGTH,
      },
    ),
  )
  const chosen = $derived(choices.fields(roadmap))
  const lastUpdated = $derived({
    name: "lastUpdated" as const,
    label: translation.t("roadmaps.edit.roadmapFields.lastUpdated"),
    multiline: false,
    date: { today: localToday },
  })
</script>

<EditForm
  fields={[...text.fields, ...chosen.fields, lastUpdated]}
  initial={{
    ...text.initial,
    ...chosen.initial,
    lastUpdated: roadmapValue(roadmap, "lastUpdated"),
  }}
  {labelledBy}
  {onDone}
/>
