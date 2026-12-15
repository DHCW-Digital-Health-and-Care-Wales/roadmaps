<script lang="ts">
  import InsetText from "@/components/layout/inset-text.svelte"
  import {
    ITEM_MAX_LENGTH,
    TAG_MAX_LENGTH,
  } from "@/domain/roadmap/field-length"
  import {
    ITEM_TEXT_FIELDS,
    itemValue,
    type ItemTextField,
    organisationIdsOf,
    organisationIdsValue,
  } from "@/domain/roadmap/roadmap-changes"
  import { ROADMAP_PLACEMENTS } from "@/domain/roadmap/roadmap-placement"
  import { useLanguage, useTranslation } from "@/i18n"

  import DetailList from "../components/detail-list.svelte"
  import EditForm from "../editing/edit-form.svelte"
  import { editFormFields } from "../editing/edit-form-fields"
  import type { EditFormField } from "../editing/edit-form-types"
  import TagList from "../editing/tag-list.svelte"
  import { useContent, useWritten } from "../hooks/use-content.svelte.ts"
  import { localiseDetails } from "../localise-details"
  import { shortNamesOf, sortOrganisations } from "../sort-organisations"
  import type { ItemFormProps } from "./dialog-types"

  /** Fields that hold paragraphs; the others are one line unless they already break. */
  const multilineItemFields: ReadonlySet<ItemTextField> = new Set([
    "description",
    "expectedOutcome",
  ])

  /**
   * The item dialog's form (STY-044, STY-046): an item's title, description, expected
   * outcome, phase and placement (STY-025 S1–S4; STY-031 S3), its tags (STY-037),
   * organisations (STY-034) and details (STY-039), the last three shut until asked for,
   * its text, tags and details held to the bounds the API's database sets (STY-155 S2).
   * Done keeps the values changed. Adding is the same form over an item with nothing in
   * it: a horizon or section is required, a note says when the item is published, and its
   * buttons are "Add item" and "Add and start another". Either way it writes nothing: the
   * caller keeps the values pending.
   */
  const {
    labelledBy,
    opened,
    item,
    tagsInUse,
    organisations,
    onDone,
    adding,
  }: ItemFormProps = $props()

  const translation = useTranslation()
  const language = useLanguage()
  const content = useContent()
  const written = useWritten()

  const text = $derived(
    editFormFields(
      ITEM_TEXT_FIELDS,
      (field) => itemValue(item, field),
      (field) => translation.t(`roadmaps.edit.itemFields.${field}`),
      {
        multiline: multilineItemFields,
        required: { title: "titleRequired" },
        maxLength: ITEM_MAX_LENGTH,
      },
    ),
  )

  // The form keeps the placement it opened on, so its options follow that one: a
  // co-lead's placing the item since can't take the none option from the form's value.
  const placementField = $derived<EditFormField<"placement">>({
    name: "placement",
    label: translation.t("roadmaps.edit.itemFields.placement"),
    multiline: false,
    // An item that is edited may stay unplaced; a new one is always placed (ADR-014).
    ...(adding && { required: "placementRequired" as const }),
    options: [
      // An unplaced item starts on none, which can't be chosen again (S4).
      ...(opened.shown.placement === null
        ? [
            {
              value: "",
              label: translation.t("roadmaps.edit.choosePlacement"),
              disabled: true,
            },
          ]
        : []),
      ...ROADMAP_PLACEMENTS.map((placement) => ({
        value: placement,
        label: translation.t(`roadmaps.items.placements.${placement}`),
      })),
    ],
  })

  // Tags stay English; those with Welsh versions are shown as the card shows them, not
  // changed (S20).
  const tagsField = $derived<EditFormField<"tags">>(
    item.hasWelshTags
      ? {
          name: "tags",
          label: translation.t("roadmaps.items.fields.tags"),
          multiline: false,
          fixed: {
            text:
              item.tags.length > 0
                ? welshTagsSnippet
                : translation.t("roadmaps.edit.tags.none"),
            notice: translation.t("roadmaps.edit.tags.welshLocked"),
          },
        }
      : {
          name: "tags",
          label: translation.t("roadmaps.edit.itemFields.tags"),
          multiline: false,
          tags: { inUse: tagsInUse },
          maxLength: TAG_MAX_LENGTH,
        },
  )

  // Short names and codes stay English; the order is the card's (ADR-014).
  const organisationsField = $derived.by<EditFormField<"organisationIds">>(
    () => {
      const unknownCodes = opened.read.unknownOrganisationCodes
      return {
        name: "organisationIds",
        label: translation.t("roadmaps.edit.itemFields.organisationIds"),
        multiline: false,
        options: sortOrganisations(
          organisations,
          ({ shortName }) => shortName,
          language.current,
        ).map(({ id, code, shortName }) => {
          const { text: label, lang } = written(
            translation.t("roadmaps.edit.organisationChoice", {
              shortName,
              code,
            }),
            "en",
          )
          return { value: id, label, lang }
        }),
        many: {
          ofValue: organisationIdsOf,
          toValue: organisationIdsValue,
          // Named as the card names them (STY-038 D2).
          summary: (chosen) => {
            const names = shortNamesOf(organisations, chosen, language.current)
            return names.length > 0 ? written(names.join(", "), "en") : null
          },
          none: translation.t("roadmaps.edit.organisations.none"),
          subject: translation.t("roadmaps.edit.organisations.subject"),
        },
        ...(unknownCodes.length > 0 && {
          hint: translation.t("roadmaps.edit.unknownOrganisations", {
            count: unknownCodes.length,
            codes: unknownCodes.join(", "),
          }),
        }),
      }
    },
  )

  // Details with Welsh versions are shown as the card shows them, not changed (S18).
  const detailsField = $derived<EditFormField<"details">>(
    item.hasWelshDetails
      ? {
          name: "details",
          label: translation.t("roadmaps.items.fields.details"),
          multiline: false,
          fixed: {
            text:
              item.details.en.length > 0
                ? welshDetailsSnippet
                : translation.t("roadmaps.edit.details.none"),
            notice: translation.t("roadmaps.edit.details.welshLocked"),
          },
        }
      : {
          name: "details",
          label: translation.t("roadmaps.edit.itemFields.details"),
          multiline: false,
          // As the one value the form keeps them as: a hyphen per level, a line each.
          maxLength: ITEM_MAX_LENGTH.details,
          // As the form opened on them, as its value is; in English, as the field's
          // own are: Welsh details are never changed here.
          details: { asListed: opened.shown.details.en },
        },
  )
</script>

{#snippet welshTagsSnippet()}
  <TagList
    tags={item.tags.map((tag) => ({
      ...content(tag),
      name: tag.en,
    }))}
  />
{/snippet}

{#snippet welshDetailsSnippet()}
  <DetailList details={localiseDetails(item.details, language.current)} />
{/snippet}

{#snippet addingNote()}
  {#if adding}
    <InsetText class="py-2 pl-4">
      <p>{translation.t(`roadmaps.edit.addItem.note.${adding.action}`)}</p>
    </InsetText>
  {/if}
{/snippet}

<EditForm
  fields={[
    ...text.fields,
    placementField,
    tagsField,
    organisationsField,
    detailsField,
  ]}
  initial={{
    ...text.initial,
    placement: itemValue(item, "placement"),
    tags: itemValue(item, "tags"),
    organisationIds: itemValue(item, "organisationIds"),
    details: itemValue(item, "details"),
  }}
  {labelledBy}
  {onDone}
  confirmLabel={adding && translation.t("roadmaps.edit.addItem.submit")}
  another={adding && {
    label: translation.t("roadmaps.edit.addItem.another"),
    onDone: adding.onAnother,
  }}
  note={adding ? addingNote : undefined}
  takesFocus={adding?.takesFocus}
  adds={adding !== undefined}
/>
