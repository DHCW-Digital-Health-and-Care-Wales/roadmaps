<script lang="ts">
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import { useTranslation } from "@/i18n"

  import ProductDetails from "../components/product-details.svelte"
  import EditControls from "./edit-controls.svelte"
  import { changedRoadmapFields, undoRoadmap } from "./pending-changes"
  import {
    usePendingChangesStore,
    useRoadmapChanges,
  } from "./pending-changes-context.svelte.ts"

  interface EditableProductDetailsProps {
    /** The roadmap as last read. */
    roadmap: Roadmap
    /** The roadmap as shown, its pending edits applied. */
    shown: Roadmap
    /** Edit was pressed: opens the roadmap dialog, with Edit, where focus returns. */
    onEdit: (from: HTMLElement | null) => void
  }

  /**
   * A roadmap's facts and its product details (`ProductDetails`), with its pending
   * English shown and tagged. Open, the details end in the Changed tag and "Undo
   * changes", while a change is pending, and an Edit that opens the roadmap dialog on
   * them (STY-043, STY-065 S3): the roadmap's title, status, product lead, vision and
   * service description (STY-025 S5), its family and category (STY-028), and when it was
   * last updated (STY-036). The details stay as they are behind the dialog. To a member
   * who may not change the roadmap they end in nothing, still there to read (STY-139 S2).
   */
  const { roadmap, shown, onEdit }: EditableProductDetailsProps = $props()

  const translation = useTranslation()
  const store = usePendingChangesStore()
  const changes = useRoadmapChanges(() => roadmap.id)
  let editButtonEl = $state.raw<HTMLButtonElement | null>(null)
  const changed = $derived(changedRoadmapFields(changes.current).length > 0)
</script>

{#snippet detailsActions()}
  <EditControls
    subject={translation.t("roadmaps.productDetails.title")}
    size="default"
    align="start"
    pending={changed ? "changed" : undefined}
    bind:editButton={editButtonEl}
    onEdit={() => {
      onEdit(editButtonEl)
    }}
    onDrop={() => {
      store.current.update(roadmap.id, undoRoadmap)
      // "Undo changes" goes with the changes.
      editButtonEl?.focus()
    }}
  />
{/snippet}

<ProductDetails
  roadmap={shown}
  {changed}
  actions={roadmap.canEdit ? detailsActions : undefined}
/>
