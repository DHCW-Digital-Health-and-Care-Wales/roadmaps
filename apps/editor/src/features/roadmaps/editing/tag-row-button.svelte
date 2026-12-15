<script lang="ts">
  import type { LucideIcon } from "@lucide/svelte"
  import type { HTMLButtonAttributes } from "svelte/elements"

  import { Button } from "@/components/ui/button"
  import { cn } from "@/lib/utils"

  type TagRowButtonProps = Omit<HTMLButtonAttributes, "class"> & {
    /** Shows `Icon` in place of `word`, which stays the button's name (S16). */
    icons: boolean
    Icon: LucideIcon
    word: string
    /** Follows `word`, for assistive technology: the button's tag. */
    subject: string
    class?: string | undefined
    ref?: HTMLButtonElement | null | undefined
  }

  /** One of a tag row's buttons, in words, or as an icon where words would not fit. */
  let {
    icons,
    Icon,
    word,
    subject,
    class: className,
    ref = $bindable(null),
    ...restProps
  }: TagRowButtonProps = $props()
</script>

<Button
  bind:ref
  type="button"
  variant="secondary"
  size={icons ? "icon-sm" : "sm"}
  title={icons ? word : undefined}
  class={className}
  {...restProps}
>
  {#if icons}
    <Icon aria-hidden="true" />
  {/if}
  <span class={cn(icons && "sr-only")}>{word}</span>
  <span class="sr-only">{subject}</span>
</Button>
