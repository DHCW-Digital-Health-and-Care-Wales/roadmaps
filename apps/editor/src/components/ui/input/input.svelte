<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  import { inputClasses } from "./input-classes"

  type InputProps = Omit<HTMLInputAttributes, "class" | "value"> & {
    class?: string | undefined
    value?: string | undefined
    ref?: HTMLInputElement | null
  }

  let {
    class: className,
    type,
    value = $bindable<string | undefined>(undefined),
    ref = $bindable(null),
    oninput,
    ...restProps
  }: InputProps = $props()

  function handleInput(
    event: Event & { currentTarget: EventTarget & HTMLInputElement },
  ) {
    value = event.currentTarget.value
    oninput?.(event)
  }
</script>

<input
  bind:this={ref}
  {type}
  {value}
  data-slot="input"
  class={cn(inputClasses, "min-h-10", className)}
  oninput={handleInput}
  {...restProps}
/>
