<script lang="ts" module>
  import type { ContentLanguage } from "@/domain/roadmap/localised-text"

  export interface WrittenTextProps {
    text: string
    written: ContentLanguage
  }
</script>

<script lang="ts">
  import { useWritten } from "../hooks/use-content.svelte.ts"
  import ShownText from "./shown-text.svelte"

  /**
   * Text shown in one language, `written`, whatever the interface's, marked where the two
   * differ. Inside a sentence it is a `<Trans>` snippet, as `ContentText` is.
   */
  const { text, written }: WrittenTextProps = $props()
  const write = useWritten()
</script>

<ShownText content={write(text, written)} />
