<script lang="ts">
  // Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils and shares the
  // DHCW text input's look (`inputClasses`); it grows with its content from three lines.
  import type { HTMLTextareaAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  import { inputClasses } from "../input"

  type TextareaProps = Omit<HTMLTextareaAttributes, "class" | "value"> & {
    class?: string | undefined
    value?: string | undefined
    ref?: HTMLTextAreaElement | null
  }

  let {
    class: className,
    value = $bindable<string | undefined>(undefined),
    ref = $bindable(null),
    oninput,
    ...restProps
  }: TextareaProps = $props()

  function handleInput(
    event: Event & { currentTarget: EventTarget & HTMLTextAreaElement },
  ) {
    value = event.currentTarget.value
    oninput?.(event)
  }
</script>

<textarea
  bind:this={ref}
  {value}
  data-slot="textarea"
  class={cn(inputClasses, "field-sizing-content min-h-24", className)}
  oninput={handleInput}
  {...restProps}></textarea>
