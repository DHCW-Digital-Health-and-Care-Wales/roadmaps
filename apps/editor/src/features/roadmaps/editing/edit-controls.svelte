<script lang="ts">
  import type { Snippet } from "svelte"

  import { cn } from "@/lib/utils"

  import DropButton from "./drop-button.svelte"
  import EditButton from "./edit-button.svelte"
  import type { Pending } from "./edit-controls-types"
  import PendingMarks from "./pending-marks.svelte"

  interface EditControlsProps {
    /** What is edited, for assistive technology: "Edit First item". */
    subject: string
    /**
     * What of it is pending, if anything: `changed`, its edits, tagged "Changed", which
     * "Undo changes" drops; `new`, the whole of an item added and not yet published,
     * tagged "New" (STY-046); or `removed`, an item removed and not yet published, tagged
     * "Removed", which "Undo removal" puts back (STY-049).
     */
    pending: Pending
    /**
     * Whether it can be edited now, which it can unless told; the buttons stay focusable
     * when not.
     */
    editable?: boolean | undefined
    /** Whether what is pending can be dropped now: as `editable`, unless told. */
    droppable?: boolean | undefined
    editButton?: HTMLButtonElement | null | undefined
    /** The drop button's element, when focus is sent to it. */
    dropButton?: HTMLButtonElement | null | undefined
    /**
     * `sm` (32px) by default, for a card; `default` (40px) at the foot of the open
     * product details (STY-065 S3).
     */
    size?: "default" | "sm" | undefined
    /** Where the buttons sit from 640px: at the row's `end` by default, as on a card. */
    align?: "start" | "end" | undefined
    /** An item's Remove, after the drop button (STY-049). */
    remove?: Snippet | undefined
    /** The moved mark's label, before the tag, beside it (STY-075 S1). */
    mark?: Snippet | undefined
    /** A control between Remove and Edit, such as an item's Move menu (STY-031). */
    move?: Snippet | undefined
    onEdit: () => void
    /** "Undo changes" or "Undo removal" was chosen. */
    onDrop: () => void
  }

  /**
   * `PendingMarks`; then "Undo changes" or "Undo removal" while something can be dropped,
   * then `remove`, `move` and Edit.
   */
  let {
    subject,
    pending,
    editable = true,
    droppable,
    editButton = $bindable(null),
    dropButton = $bindable(null),
    size = "sm",
    align = "end",
    remove,
    mark,
    move,
    onEdit,
    onDrop,
  }: EditControlsProps = $props()

  const canDrop = $derived(droppable ?? editable)
</script>

<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
  <PendingMarks {pending} {mark} {subject} />
  <div class={cn("flex flex-wrap gap-2", align === "end" && "sm:ml-auto")}>
    <DropButton
      bind:ref={dropButton}
      {subject}
      {pending}
      disabled={!canDrop}
      {size}
      {onDrop}
    />
    {@render remove?.()}
    {@render move?.()}
    <EditButton
      bind:ref={editButton}
      {subject}
      disabled={!editable}
      {size}
      {onEdit}
    />
  </div>
</div>
