<script lang="ts">
  import type { Sentence, SentencePart } from "../i18n"

  interface Props {
    parts: SentencePart | Sentence
  }

  const { parts }: Props = $props()

  function isSentence(value: SentencePart | Sentence): value is Sentence {
    return Array.isArray(value)
  }

  const list = $derived<Sentence>(isSentence(parts) ? parts : [parts])
</script>

{#snippet renderPart(part: SentencePart)}
  {#if typeof part === "string"}{part}{:else if part.kind === "marked"}{#if part.lang}<span
        lang={part.lang}
      >
        {part.text}
      </span>{:else}{part.text}{/if}{:else if part.kind === "sr-only"}<span
      class="sr-only"
    >
      {#each part.parts as child, index (index)}{@render renderPart(
          child,
        )}{/each}
    </span>{:else}{@render part.snippet()}{/if}
{/snippet}

{#each list as part, index (index)}{@render renderPart(part)}{/each}
