<script lang="ts" module>
  import type { NavigationEntryShape } from "./navigation-entry-shared"

  export interface NavigationButtonProps extends NavigationEntryShape {
    /**
     * Whether it is pressed, to sight and to a screen reader; none in a rail, where
     * pressing always opens.
     */
    pressed: boolean | undefined
    onPress: () => void
    /** Takes focus as it shows, where the Product Lead pressed its rail form. */
    ref?: HTMLButtonElement | null | undefined
  }
</script>

<script lang="ts">
  import type { Snippet } from "svelte"

  import { cn } from "@/lib/utils"

  import NavigationEntryItem from "./navigation-entry-item.svelte"
  import { linkClasses } from "./navigation-entry-shared"

  /**
   * An entry that does something rather than leads somewhere, drawn as a link is, and
   * pressed or not as a toggle: the count of unpublished changes while two or more
   * roadmaps have them, which shows only those roadmaps (STY-063). A plain `<button>` in
   * the links' classes, not `Button variant="navigation"`, whose bold type and press
   * shift would set it apart from the entries around it.
   */
  let {
    rail,
    name,
    nameLang,
    mark,
    pressed,
    onPress,
    ref = $bindable(null),
  }: NavigationButtonProps = $props()
</script>

<NavigationEntryItem {rail} {name} {nameLang} {mark}>
  {#snippet around(label: Snippet, triggerProps: Record<string, unknown>)}
    <button
      {...triggerProps}
      bind:this={ref}
      type="button"
      aria-pressed={pressed}
      onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
        const triggerClick = triggerProps.onclick as
          ((e: MouseEvent) => void) | undefined
        triggerClick?.(event)
        onPress()
      }}
      class={cn(linkClasses(rail, mark), "w-full text-start")}
    >
      {@render label()}
    </button>
  {/snippet}
</NavigationEntryItem>
