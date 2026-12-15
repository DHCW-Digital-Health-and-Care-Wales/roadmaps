<script lang="ts" generics="T extends string">
  import { Button } from "@/components/ui/button"
  import { createMeasure } from "@/lib/use-measure.svelte.ts"
  import { cn } from "@/lib/utils"

  import { holderClasses, type SegmentedSwitchProps } from "./segmented-switch"

  /**
   * Each part's squared corners and shared border, side by side or stacked: the first's
   * right or bottom corners, the second's left or top, their borders one.
   */
  const JOINED_CLASSES = {
    row: [
      {
        holder: "rounded-r-none has-aria-pressed:after:rounded-r-none",
        button: "rounded-r-none",
      },
      {
        holder: "-ml-px rounded-l-none has-aria-pressed:after:rounded-l-none",
        button: "rounded-l-none",
      },
    ],
    stacked: [
      {
        holder: "rounded-b-none has-aria-pressed:after:rounded-b-none",
        button: "rounded-b-none",
      },
      {
        holder: "-mt-px rounded-t-none has-aria-pressed:after:rounded-t-none",
        button: "rounded-t-none",
      },
    ],
  } as const

  /** Whether the second button has wrapped under the first. */
  function hasStacked(group: HTMLElement): boolean {
    const [first, second] = group.children
    return (
      first instanceof HTMLElement &&
      second instanceof HTMLElement &&
      second.offsetTop > first.offsetTop
    )
  }

  /**
   * A group of two joined buttons, the choice in use pressed (`aria-pressed`): the view of
   * a roadmap's items (STY-067) and of the roadmap list (STY-196). Each keeps focus as it
   * is pressed. Where the two don't fit side by side, as at 320px in Welsh, the second
   * wraps under the first and both take the full width, joined top to bottom, so the page
   * never scrolls sideways.
   */
  const {
    label,
    choices,
    value,
    onChoose,
    size = "default",
    class: className,
  }: SegmentedSwitchProps<T> = $props()

  // Measured again as the words change, as a count or the language does.
  const stacked = createMeasure(
    () => choices.map((choice) => choice.label).join(" "),
    hasStacked,
    false,
  )
  const joinedClasses = $derived(
    JOINED_CLASSES[stacked.current ? "stacked" : "row"],
  )
</script>

<div
  {@attach stacked.attach}
  role="group"
  aria-label={label}
  class={cn("flex w-fit max-w-full flex-wrap", className)}
>
  {#each choices as choice, index (choice.value)}
    <!-- Each grows to its line's width, which it fills only once the two stack. -->
    <span class={cn(holderClasses, "grow", joinedClasses[index]?.holder)}>
      <Button
        bind:ref={
          () => choice.ref?.current ?? null,
          (el: HTMLButtonElement | null) => {
            if (choice.ref) choice.ref.current = el
          }
        }
        id={choice.id}
        variant="secondary"
        {size}
        aria-pressed={value === choice.value}
        class={cn("w-full bg-transparent", joinedClasses[index]?.button)}
        onclick={() => {
          onChoose(choice.value)
        }}
      >
        {@render choice.icon?.()}
        {choice.label}
      </Button>
    </span>
  {/each}
</div>
