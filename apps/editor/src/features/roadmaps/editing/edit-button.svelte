<script lang="ts">
  import { Pencil } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  interface EditButtonProps {
    /** What the button acts on, for assistive technology: "Edit First item". */
    subject: string
    /** Held, though focusable: what it does can't be done for now. */
    disabled: boolean
    size: "default" | "sm"
    iconOnly?: boolean | undefined
    ref?: HTMLButtonElement | null | undefined
    onEdit: () => void
  }

  /** Edit, its word shown unless `iconOnly`, its name the same either way. */
  let {
    subject,
    disabled,
    size,
    iconOnly = false,
    ref = $bindable(null),
    onEdit,
  }: EditButtonProps = $props()

  const translation = useTranslation()
</script>

<Button
  bind:ref
  variant="secondary"
  size={iconOnly ? "icon-sm" : size}
  {disabled}
  focusableWhenDisabled
  onclick={onEdit}
>
  <Pencil data-icon="inline-start" aria-hidden="true" />
  <span class={cn(iconOnly && "sr-only")}>
    {translation.t("roadmaps.edit.edit")}
  </span>
  <span class="sr-only">{subject}</span>
</Button>
