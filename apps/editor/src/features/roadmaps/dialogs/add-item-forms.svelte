<script lang="ts">
  import { CircleCheck } from "@lucide/svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import type { ItemValues } from "@/domain/roadmap/roadmap-changes"
  import {
    isRoadmapPlacement,
    type RoadmapPlacement,
  } from "@/domain/roadmap/roadmap-placement"
  import { Trans } from "@/i18n"

  import ContentText from "../components/content-text.svelte"
  import { blankItem } from "../editing/pending-changes"
  import type { AddingItems, AfterAdding, ItemFormProps } from "./dialog-types"
  import ItemForm from "./item-form.svelte"

  /** The item "Add and start another" last added, and how many it has added. */
  interface LastAdded {
    count: number
    title: string
    placement: RoadmapPlacement | null
  }

  type AddItemFormsProps = AddingItems &
    Pick<ItemFormProps, "labelledBy" | "tagsInUse" | "organisations">

  /**
   * The adding form, and after each "Add and start another" a new one in its place: empty,
   * on the same horizon or section, with focus in its title, under a line saying what was
   * added (STY-046 S4). The line's place is there from the start, so it is announced. The
   * first form is empty too, unless quick add gives it a title and a placement (`start`).
   */
  const {
    action,
    start,
    onAdd,
    labelledBy,
    tagsInUse,
    organisations,
  }: AddItemFormsProps = $props()

  let last = $state<LastAdded | null>(null)

  // No horizon is chosen to start with, unless quick add chose one; the next form keeps
  // the last one's (D4, D5).
  const begun = $derived<ItemValues>(
    last
      ? { placement: last.placement ?? "" }
      : {
          placement: start?.placement ?? "",
          ...(start && { title: start.title }),
        },
  )
  const item = $derived(blankItem(begun))

  const add = (then: AfterAdding) => (changed: ItemValues) => {
    // The form gives the values changed since it opened, so not those it began with.
    const values = { ...begun, ...changed }
    onAdd(values, then)
    if (then === "close") return
    const { title = "", placement = "" } = values
    last = {
      count: (last?.count ?? 0) + 1,
      title,
      placement: isRoadmapPlacement(placement) ? placement : null,
    }
  }
</script>

<div class="flex flex-col pinned:min-h-0 pinned:grow">
  <div role="status">
    {#if last}
      {@const lastTitle = last.title}
      <DismissibleNotice
        role="note"
        variant="success"
        Icon={CircleCheck}
        class="mb-4 pinned:mx-6 pinned:mt-4 pinned:mb-0 pinned:w-auto"
      >
        <p class="pinned:line-clamp-3 pinned:wrap-anywhere">
          <Trans i18nKey="roadmaps.edit.addItem.added">
            {#snippet title()}
              <ContentText value={{ en: lastTitle, cy: "" }} />
            {/snippet}
          </Trans>
        </p>
      </DismissibleNotice>
    {/if}
  </div>
  {#key last?.count ?? 0}
    <ItemForm
      {labelledBy}
      {tagsInUse}
      {organisations}
      opened={{ read: item, shown: item }}
      {item}
      onDone={add("close")}
      adding={{
        action,
        takesFocus: last !== null,
        onAnother: add("another"),
      }}
    />
  {/key}
</div>
