<script lang="ts">
  // Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is
  // DHCW's checkbox (src/components/forms/_checkboxes.scss at the pinned release): a 40px
  // square with the text input's 2px --input border, square corners and background, a
  // tick in the text colour when checked, and the `focus-ring` on focus. Upstream's sizes,
  // tints, rings and `dark:` overrides go. A compact 24px square fits the optional
  // bilingual choice beside the invitation message (STY-113 D17).
  import { Check } from "@lucide/svelte"
  import { Checkbox as CheckboxPrimitive } from "bits-ui"

  import { cn } from "@/lib/utils"

  // Omit `name`: bits-ui renders a `<HiddenInput>` with an inline `style="..."`
  // attribute whenever `name` is set, which strict CSP `style-src 'self'` refuses.
  type CheckboxProps = Omit<
    CheckboxPrimitive.RootProps,
    "class" | "children" | "child" | "checked" | "onCheckedChange" | "name"
  > & {
    class?: string | undefined
    size?: "default" | "sm"
    checked?: boolean | undefined
    onCheckedChange?: ((checked: boolean) => void) | undefined
  }

  let {
    class: className,
    size = "default",
    checked = $bindable<boolean | undefined>(undefined),
    onCheckedChange,
    ref = $bindable(null),
    ...restProps
  }: CheckboxProps = $props()

  let uncontrolledChecked = $state(false)
</script>

<CheckboxPrimitive.Root
  bind:ref
  bind:checked={
    () => checked ?? uncontrolledChecked,
    (next) => {
      if (checked === undefined) {
        uncontrolledChecked = next
      } else if (!onCheckedChange) {
        checked = next
      }
      onCheckedChange?.(next)
    }
  }
  data-slot="checkbox"
  class={cn(
    "flex shrink-0 items-center justify-center rounded-none border-2 border-input bg-background text-foreground outline-none focus-visible:focus-ring data-disabled:cursor-not-allowed data-disabled:bg-muted",
    size === "sm" ? "size-6" : "size-10",
    className,
  )}
  {...restProps}
>
  {#snippet children({ checked: isChecked })}
    <span
      data-slot="checkbox-indicator"
      class={cn(
        "grid place-content-center",
        size === "sm" ? "[&>svg]:size-4" : "[&>svg]:size-7",
      )}
    >
      {#if isChecked}
        <Check aria-hidden="true" strokeWidth={3.5} />
      {/if}
    </span>
  {/snippet}
</CheckboxPrimitive.Root>
