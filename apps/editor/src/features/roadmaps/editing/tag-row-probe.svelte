<script lang="ts">
  import { Badge } from "@/components/ui/badge"
  import { buttonVariants } from "@/components/ui/button"

  interface TagRowProbeProps {
    tags: readonly string[]
    words: readonly string[]
  }

  /**
   * Each tag at its own width, after a row's buttons in words, for `useRowIcons` to
   * measure whether they fit side by side, finding it by `data-tag-probe`: never seen, and
   * no part of the list for assistive technology.
   */
  const { tags, words }: TagRowProbeProps = $props()
</script>

<li
  role="presentation"
  aria-hidden="true"
  data-tag-probe=""
  class="invisible absolute flex h-0 w-0 overflow-hidden whitespace-nowrap"
>
  <span class="flex shrink-0 gap-2">
    {#each words as word (word)}
      <span class={buttonVariants({ variant: "secondary", size: "sm" })}>
        {word}
      </span>
    {/each}
  </span>
  {#each tags as tag (tag)}
    <Badge class="max-w-none whitespace-nowrap">{tag}</Badge>
  {/each}
</li>
