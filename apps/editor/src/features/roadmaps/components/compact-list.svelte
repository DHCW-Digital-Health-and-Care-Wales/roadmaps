<script lang="ts">
  import type { Snippet } from "svelte"
  import type { HTMLAttributes } from "svelte/elements"

  import { cn } from "@/lib/utils"

  type CompactListProps = Omit<HTMLAttributes<HTMLUListElement>, "class"> & {
    class?: string | undefined
    children?: Snippet | undefined
  }

  /**
   * A list of the compact view's rows, one under another in one bordered box, a rule
   * between each (STY-067): the rows of a placement and their skeleton alike. A container
   * of its own, so a moved mark's label is cut by the list's width (STY-071 D6).
   */
  const {
    class: className,
    children,
    ...restProps
  }: CompactListProps = $props()
</script>

<!-- Holding no pinned bar: a size container can contain them. -->
<div class="@container">
  <ul
    class={cn("border bg-card text-card-foreground", className)}
    {...restProps}
  >
    {@render children?.()}
  </ul>
</div>
