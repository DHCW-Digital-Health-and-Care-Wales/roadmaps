<script lang="ts">
  import type { Snippet } from "svelte"

  import type { Pending } from "./edit-controls-types"
  import PendingTag from "./pending-tag.svelte"

  interface PendingMarksProps {
    pending: Pending
    mark?: Snippet | undefined
    subject: string
  }

  /**
   * The moved mark's label, if the item carries it, then "Changed", "New" or "Removed",
   * together, where one line can't hold both, the second wrapping under the first; nothing
   * when it has neither.
   */
  const { pending, mark, subject }: PendingMarksProps = $props()
</script>

{#if mark ?? pending}
  <div class="flex flex-wrap items-center gap-2">
    {@render mark?.()}
    <PendingTag {pending} {subject} />
  </div>
{/if}
