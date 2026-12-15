<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type CardGridProps = Omit<HTMLAttributes<HTMLUListElement>, "class"> & {
    /** Each row as tall as its tallest card, once there are columns. */
    evenRows?: boolean | undefined
    class?: string | undefined
    children?: Snippet | undefined
  }

  /**
   * A list of cards in one, two, then three columns, 16px apart and 20px from `sm`, DHCW's
   * card group gutter: the roadmap cards, the item cards and their skeletons alike. The
   * columns follow the room the page has, not the screen's width, so beside the shell's
   * open navigation a 1280px desktop has two, and folded to its rail three (STY-054 D5).
   */
  const {
    evenRows = false,
    class: className,
    children,
    ...restProps
  }: CardGridProps = $props()
</script>

<!-- A container of its own, holding no pinned bar: a size container can contain them. -->
<div class="@container">
  <ul
    class={cn(
      "grid grid-cols-1 gap-4 sm:gap-5 @xl:grid-cols-2 @5xl:grid-cols-3",
      evenRows && "@xl:auto-rows-fr",
      className,
    )}
    {...restProps}
  >
    {@render children?.()}
  </ul>
</div>
