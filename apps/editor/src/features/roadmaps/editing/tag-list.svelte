<script lang="ts">
  import { Badge } from "@/components/ui/badge"

  import type { ShownTag } from "./tag-list-types"

  interface TagListProps {
    tags: readonly ShownTag[]
  }

  /**
   * An item's tags on one line, wrapping, each as a tag, known by its English name:
   * reading drops a repeat, and editing refuses one.
   */
  const { tags }: TagListProps = $props()
</script>

<ul class="flex flex-wrap gap-1.5">
  {#each tags as { name, text, lang } (name)}
    <li class="flex max-w-full">
      <Badge {lang}>{text}</Badge>
    </li>
  {/each}
</ul>
