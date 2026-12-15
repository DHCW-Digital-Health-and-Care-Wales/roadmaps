<script lang="ts">
  import { Trash } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  interface RemoveButtonProps {
    /** What the button acts on, for assistive technology: "Remove First item". */
    subject: string
    /** Held, though focusable: what it does can't be done for now. */
    disabled: boolean
    size: "default" | "sm"
    ref?: HTMLButtonElement | null | undefined
    onRemove: () => void
  }

  /**
   * Remove, on an item the roadmap holds or a new one, which asks first (STY-049 S1,
   * S10).
   */
  let {
    subject,
    disabled,
    size,
    ref = $bindable(null),
    onRemove,
  }: RemoveButtonProps = $props()

  const translation = useTranslation()
</script>

<Button
  bind:ref
  variant="secondary"
  {size}
  {disabled}
  focusableWhenDisabled
  onclick={onRemove}
>
  <Trash data-icon="inline-start" aria-hidden="true" />
  {translation.t("roadmaps.edit.remove")}
  <span class="sr-only">{subject}</span>
</Button>
