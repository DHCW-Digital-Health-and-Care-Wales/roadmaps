<script lang="ts">
  import { Plus, Trash } from "@lucide/svelte"

  import { Badge } from "@/components/ui/badge"
  import { useTranslation } from "@/i18n"

  import ChangedTag from "./changed-tag.svelte"
  import type { Pending } from "./edit-controls-types"

  interface PendingTagProps {
    pending: Pending
    /** Names what is new or removed, for assistive technology: "New First item". */
    subject: string
  }

  /** "Changed", "New" or "Removed" for what is pending, or nothing. */
  const { pending, subject }: PendingTagProps = $props()

  const translation = useTranslation()
</script>

{#if pending === "changed"}
  <ChangedTag />
{:else if pending === "new" || pending === "removed"}
  {@const Icon = pending === "new" ? Plus : Trash}
  <Badge variant="info">
    <Icon data-icon="inline-start" aria-hidden="true" />
    {translation.t(`roadmaps.edit.${pending}`)}
    <span class="sr-only">{subject}</span>
  </Badge>
{/if}
