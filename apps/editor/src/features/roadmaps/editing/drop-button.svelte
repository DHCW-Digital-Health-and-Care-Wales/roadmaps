<script lang="ts">
  import { Undo2 } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  import type { Pending } from "./edit-controls-types"

  interface DropButtonProps {
    /** What the button acts on, for assistive technology: "Undo changes First item". */
    subject: string
    pending: Pending
    /** Held, though focusable: what it does can't be done for now. */
    disabled: boolean
    size: "default" | "sm"
    ref?: HTMLButtonElement | null | undefined
    onDrop: () => void
  }

  /**
   * "Undo changes", which drops what is pending, or "Undo removal", which puts back an
   * item removed (STY-049 S3); nothing for what is new, or not pending.
   */
  let {
    subject,
    pending,
    disabled,
    size,
    ref = $bindable(null),
    onDrop,
  }: DropButtonProps = $props()

  const translation = useTranslation()
</script>

{#if pending === "changed" || pending === "removed"}
  <Button
    bind:ref
    variant="secondary"
    {size}
    {disabled}
    focusableWhenDisabled
    onclick={onDrop}
  >
    <Undo2 data-icon="inline-start" aria-hidden="true" />
    {translation.t(
      pending === "removed"
        ? "roadmaps.edit.undoRemoval"
        : "roadmaps.edit.undo",
    )}
    <span class="sr-only">{subject}</span>
  </Button>
{/if}
