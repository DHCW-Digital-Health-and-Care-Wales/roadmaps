<script lang="ts">
  import { useLanguage } from "../i18n"
  import { parseTextBlocks } from "../lib/text"
  import type { Localised } from "../lib/types"

  /**
   * Sheet text as paragraphs and bullet lists (see `parseTextBlocks`), marking
   * English fallbacks with `lang="en"` like `<ContentText>`.
   */
  interface Props {
    value: Localised
    class?: string
  }

  const { value, class: className = "" }: Props = $props()
  const language = useLanguage()
  const resolved = $derived(language.resolve(value))
  const blocks = $derived(parseTextBlocks(resolved.text))
</script>

<div lang={resolved.lang} class="space-y-2 {className}">
  {#each blocks as block, i (i)}
    {#if block.type === "list"}
      <ul class="list-disc space-y-0.5 pl-5">
        {#each block.items as item, j (j)}
          <li>{item}</li>
        {/each}
      </ul>
    {:else}
      <p>{block.text}</p>
    {/if}
  {/each}
</div>
