<script lang="ts" module>
  import type { ShownContent } from "../shown-content"

  export interface ShownTextProps {
    content: ShownContent
  }
</script>

<script lang="ts">
  const { content }: ShownTextProps = $props()
</script>

{#if content.lang}<span lang={content.lang}>
    {content.text}
  </span>{:else}{content.text}{/if}
