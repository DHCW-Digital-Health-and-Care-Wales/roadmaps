<script lang="ts" module>
  import type { LocalisedText } from "@/domain/roadmap/localised-text"

  export interface ContentTextProps {
    value: LocalisedText
  }
</script>

<script lang="ts">
  import { useContent } from "../hooks/use-content.svelte.ts"
  import ShownText from "./shown-text.svelte"

  /**
   * Roadmap content in the interface's language. English shown in place of empty Welsh
   * is marked `lang="en"`, so a screen reader reads it as English (WCAG 2.2 SC 3.1.2);
   * text in the interface's language carries no `lang` of its own. Inside a sentence it
   * is a `<Trans>` snippet, so only it is marked; an attribute takes `localise()`,
   * unmarked (ADR-008).
   */
  const { value }: ContentTextProps = $props()
  const content = useContent()
</script>

<ShownText content={content(value)} />
