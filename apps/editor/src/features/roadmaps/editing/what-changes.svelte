<script lang="ts">
  import type { LocalisedText } from "@/domain/roadmap/localised-text"
  import { hasOnlyTitle } from "@/domain/roadmap/new-item"
  import type {
    EditableItemField,
    EditableRoadmapField,
    RoadmapChanges,
  } from "@/domain/roadmap/roadmap-changes"
  import { ROADMAP_PLACEMENTS } from "@/domain/roadmap/roadmap-placement"
  import { useTranslation } from "@/i18n"

  import ContentText from "../components/content-text.svelte"
  import FieldName from "../components/field-name.svelte"
  import { changedParts } from "./pending-changes"
  import { hasPendingOrder } from "./pending-orders"

  interface WhatChangesProps {
    /** The roadmap's pending changes, which a dialog asks before writing. */
    changes: RoadmapChanges
  }

  type ListedChange =
    | {
        key: string
        kind: "roadmap"
        fields: readonly EditableRoadmapField[]
      }
    | {
        key: string
        kind: "order"
        placement: (typeof ROADMAP_PLACEMENTS)[number]
      }
    | {
        key: string
        kind: "item"
        title: LocalisedText
        fields: readonly EditableItemField[]
      }
    | {
        key: string
        kind: "removal"
        title: LocalisedText
      }
    | {
        key: string
        kind: "new"
        title: string
        titleOnly: boolean
      }

  /**
   * "What changes", in a dialog that asks before a roadmap's pending changes are written:
   * each changed part by name with its changed fields, each item removed marked as
   * removed (STY-049 S5), then each new item by its title, marked as new, and as having
   * only a title when it has no more (STY-025 S9, STY-047 S1, STY-082), in the page's
   * order. A placement whose order is pending is one line, by its heading: the new order
   * is not listed (STY-050 S6). One list, whatever is pending: the roadmap's own text, the
   * placements reordered, the items the roadmap holds, then the new ones.
   */
  const { changes }: WhatChangesProps = $props()

  const translation = useTranslation()

  const listed = $derived.by<readonly ListedChange[]>(() => {
    const parts = changedParts(changes)
    return [
      ...parts.flatMap<ListedChange>((part) =>
        part.kind === "roadmap"
          ? [{ key: "roadmap", kind: "roadmap", fields: part.fields }]
          : [],
      ),
      ...ROADMAP_PLACEMENTS.filter((placement) =>
        hasPendingOrder(changes.orders, placement),
      ).map<ListedChange>((placement) => ({
        key: `order-${placement}`,
        kind: "order",
        placement,
      })),
      ...parts.flatMap<ListedChange>((part) => {
        switch (part.kind) {
          case "item":
            return [
              {
                key: `item-${String(part.position)}`,
                kind: "item",
                title: part.item.title,
                fields: part.fields,
              },
            ]
          // An item removed is one change, whatever is pending beneath it (STY-049 S5).
          case "removal":
            return [
              {
                key: `removal-${String(part.position)}`,
                kind: "removal",
                title: part.item.title,
              },
            ]
          default:
            return []
        }
      }),
      // A new item is English alone, and no field of it is a change of its own.
      // One with only a title says so, whichever way it was added (STY-082).
      ...changes.newItems.map<ListedChange>((newItem) => ({
        key: `new-${newItem.id}`,
        kind: "new",
        title: newItem.values.title,
        titleOnly: hasOnlyTitle(newItem),
      })),
    ]
  })
</script>

<div class="flex flex-col gap-2">
  <h3 class="font-bold">
    {translation.t("roadmaps.publish.dialog.changes")}
  </h3>
  <ul class="flex list-disc flex-col gap-1.5 pl-5">
    {#each listed as entry (entry.key)}
      <li class="wrap-break-word">
        <span class="font-bold">
          {#if entry.kind === "roadmap"}{translation.t(
              "roadmaps.productDetails.title",
            )}{:else if entry.kind === "order"}{translation.t(
              `roadmaps.items.placements.${entry.placement}`,
            )}{:else if entry.kind === "new"}<ContentText
              value={{ en: entry.title, cy: "" }}
            />{:else}<ContentText value={entry.title} />{/if}
        </span><span class="block text-body-xs text-muted-foreground">
          {#if entry.kind === "roadmap"}{#each entry.fields as field, index (field)}{index >
              0
                ? ", "
                : ""}{translation.t(
                `roadmaps.edit.roadmapFields.${field}`,
              )}{/each}{:else if entry.kind === "order"}{translation.t(
              "roadmaps.edit.order.changed",
            )}{:else if entry.kind === "item"}{#each entry.fields as field, index (field)}{index >
              0
                ? ", "
                : ""}<FieldName
                {field}
                text={translation.t(`roadmaps.edit.itemFields.${field}`)}
              />{/each}{:else if entry.kind === "removal"}{translation.t(
              "roadmaps.publish.dialog.removed",
            )}{:else}{entry.titleOnly
              ? translation.t("roadmaps.publish.dialog.newItemTitleOnly")
              : translation.t("roadmaps.publish.dialog.newItem")}{/if}
        </span>
      </li>
    {/each}
  </ul>
</div>
