<script lang="ts">
  // Deviates from upstream shadcn (ADR-010): imports cn from @/lib/utils. The look is
  // DHCW's select (src/components/forms/_select.scss at the pinned release): the text
  // input's border, corners, text and focus (`inputClasses`), at least 40px tall and 12rem
  // wide from tablet, with room on the right for the chevron. Upstream's sizes, tints and
  // `dark:` overrides go, and options keep the platform's own colours.
  import { ChevronDown } from "@lucide/svelte"
  import type { Snippet } from "svelte"
  import type { HTMLSelectAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  import { inputClasses } from "../input"

  type NativeSelectProps = Omit<
    HTMLSelectAttributes,
    "class" | "size" | "multiple" | "value"
  > & {
    class?: string | undefined
    value?: string | undefined
    ref?: HTMLSelectElement | null
    children?: Snippet
  }

  let {
    class: className,
    value = $bindable<string | undefined>(undefined),
    ref = $bindable(null),
    children,
    onchange,
    ...restProps
  }: NativeSelectProps = $props()

  function handleChange(
    event: Event & { currentTarget: EventTarget & HTMLSelectElement },
  ) {
    value = event.currentTarget.value
    onchange?.(event)
  }
</script>

<div
  class={cn("group/native-select relative w-fit max-w-full", className)}
  data-slot="native-select-wrapper"
>
  <select
    bind:this={ref}
    {value}
    data-slot="native-select"
    class={cn(
      inputClasses,
      "min-h-10 cursor-pointer appearance-none pr-9 disabled:cursor-not-allowed sm:min-w-48",
    )}
    onchange={handleChange}
    {...restProps}
  >
    {@render children?.()}
  </select>
  <ChevronDown
    class="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-foreground group-has-[select:disabled]/native-select:text-muted-foreground"
    aria-hidden="true"
    data-slot="native-select-icon"
  />
</div>
