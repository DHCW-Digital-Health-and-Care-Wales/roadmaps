<script lang="ts">
  import { Plus } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  interface AddItemButtonProps {
    ref?: HTMLButtonElement | null | undefined
    /** The roadmap's items are not read, so none can be added to them yet. */
    disabled?: boolean | undefined
    /**
     * An icon alone, still named "Add an item", as in a phone's stuck header (STY-052
     * D18).
     */
    compact?: boolean | undefined
    class?: string | undefined
    onAdd: () => void
  }

  /**
   * "Add an item", which opens the item dialog to add one (STY-046 S1): with a roadmap's
   * page's actions, and in the panel of a roadmap that has none. Unavailable, but
   * focusable, while the roadmap's items are not read. It opens the dialog while the
   * session has expired too, since adding writes nothing until a publish (STY-080 D7).
   */
  let {
    ref = $bindable<HTMLButtonElement | null>(null),
    disabled = false,
    compact = false,
    class: className,
    onAdd,
  }: AddItemButtonProps = $props()

  const translation = useTranslation()
</script>

<Button
  bind:ref
  {disabled}
  focusableWhenDisabled
  size={compact ? "icon" : "default"}
  class={className}
  onclick={onAdd}
>
  <Plus data-icon="inline-start" aria-hidden="true" />
  <span class={cn(compact && "sr-only")}>
    {translation.t("roadmaps.edit.addItem.title")}
  </span>
</Button>
