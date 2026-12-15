<script lang="ts">
  import { useStrings } from "../i18n"
  import type { Category } from "../lib/content"
  import ContentText from "./content-text.svelte"

  /** A landing page group's name: its category's, or "Other roadmaps". */
  interface Props {
    category: Category
  }

  const { category }: Props = $props()
  const strings = useStrings()
</script>

{#if category.name}<ContentText value={category.name} />{:else}{strings
    .otherCategory.label}{/if}
