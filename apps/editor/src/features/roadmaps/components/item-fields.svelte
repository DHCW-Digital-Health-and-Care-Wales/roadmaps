<script lang="ts">
  import { localise } from "@/domain/roadmap/localised-text"
  import type { Organisation } from "@/domain/roadmap/organisation"
  import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
  import { useLanguage, useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import { useContent, useWritten } from "../hooks/use-content.svelte.ts"
  import { localiseDetails } from "../localise-details"
  import type { ShownContent, ShownDetail } from "../shown-content"
  import { shortNamesOf } from "../sort-organisations"
  import CutDetails from "./cut-details.svelte"
  import CutField from "./cut-field.svelte"
  import FieldName from "./field-name.svelte"

  /** Each field's label, in the order the fields are shown. */
  const fieldLabels = {
    phase: "roadmaps.items.fields.phase",
    description: "roadmaps.items.fields.description",
    expectedOutcome: "roadmaps.items.fields.expectedOutcome",
    tags: "roadmaps.items.fields.tags",
    organisations: "roadmaps.items.fields.organisations",
    details: "roadmaps.items.fields.details",
  } as const

  type ItemFieldKey = keyof typeof fieldLabels

  type ShownItemField =
    | { key: ItemFieldKey; kind: "text"; value: readonly ShownContent[] }
    | { key: "details"; kind: "details"; details: readonly ShownDetail[] }

  interface ItemFieldsProps {
    item: RoadmapItem
    /** The organisation list, which the item's `organisationIds` name (ADR-014). */
    organisations: readonly Organisation[]
    /** In two columns, as a desktop's opened row shows them (STY-067 S6). */
    columns?: boolean | undefined
  }

  /**
   * Each field an item has but its title, under a label, with no empty labels, each cut
   * after three lines with "Show more" to read the rest (STY-066): as a card shows them,
   * and an opened row of the compact view (STY-067 S6, S7). Text keeps its line breaks;
   * its organisations show by short name, the national one first (ADR-014). Nothing
   * where the item has no field.
   */
  const { item, organisations, columns = false }: ItemFieldsProps = $props()

  const translation = useTranslation()
  const language = useLanguage()
  const content = useContent()
  const written = useWritten()

  const title = $derived(localise(item.title, language.current))

  const fields = $derived.by<readonly ShownItemField[]>(() => {
    const list: ShownItemField[] = []
    if (item.phase) {
      list.push({ key: "phase", kind: "text", value: [content(item.phase)] })
    }
    if (item.description) {
      list.push({
        key: "description",
        kind: "text",
        value: [content(item.description)],
      })
    }
    if (item.expectedOutcome) {
      list.push({
        key: "expectedOutcome",
        kind: "text",
        value: [content(item.expectedOutcome)],
      })
    }
    if (item.tags.length > 0) {
      list.push({ key: "tags", kind: "text", value: item.tags.map(content) })
    }
    // Short names are English in both languages (ADR-014).
    const named = shortNamesOf(
      organisations,
      item.organisationIds,
      language.current,
    )
    if (named.length > 0) {
      list.push({
        key: "organisations",
        kind: "text",
        value: named.map((name) => written(name, "en")),
      })
    }
    if (item.details.en.length > 0) {
      list.push({
        key: "details",
        kind: "details",
        details: localiseDetails(item.details, language.current),
      })
    }
    return list
  })

  /** What a button under a cut field says it shows more of, for assistive technology. */
  function cutSubject(key: ItemFieldKey): string {
    return translation.t(`roadmaps.items.cut.of.${key}`, { item: title })
  }
</script>

{#if fields.length > 0}
  <dl
    class={cn(
      "text-body-xs",
      columns
        ? "max-w-190 columns-2 gap-8 *:mb-2.5 *:break-inside-avoid"
        : "flex flex-col gap-2.5",
    )}
  >
    {#each fields as field (field.key)}
      <div class="flex flex-col gap-0.5">
        <dt class="font-bold">
          <FieldName
            field={field.key}
            text={translation.t(fieldLabels[field.key])}
          />
        </dt>
        <dd class="wrap-break-word whitespace-pre-line">
          {#if field.kind === "details"}
            <CutDetails
              details={field.details}
              subject={cutSubject("details")}
            />
          {:else}
            <CutField value={field.value} subject={cutSubject(field.key)} />
          {/if}
        </dd>
      </div>
    {/each}
  </dl>
{/if}
