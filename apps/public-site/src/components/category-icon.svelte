<script lang="ts">
  import type { Category } from "../lib/content"

  const SIZES = {
    small: { circle: "h-10 w-10", icon: "h-5 w-5" },
    large: { circle: "h-12 w-12", icon: "h-6 w-6" },
  }

  /** A category's icon, white on its colour. Decorative. */
  interface Props {
    category: Category
    size: keyof typeof SIZES
  }

  const { category, size }: Props = $props()
  const Icon = $derived(category.icon)
</script>

<span
  aria-hidden="true"
  class="grid shrink-0 place-items-center rounded-full text-white {SIZES[size]
    .circle}"
  style:background-color={category.colour}
>
  <Icon class={SIZES[size].icon} />
</span>
