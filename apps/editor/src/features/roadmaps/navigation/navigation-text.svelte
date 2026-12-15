<script lang="ts" module>
  import type { NavigationEntryShape } from "./navigation-entry-shared"

  export type NavigationTextProps = NavigationEntryShape
</script>

<script lang="ts">
  import type { Snippet } from "svelte"

  import NavigationEntryItem from "./navigation-entry-item.svelte"
  import { boxClasses } from "./navigation-entry-shared"

  /**
   * An entry that says something and leads nowhere, drawn as a link is: the count of
   * unpublished changes while there is no roadmap to lead to, and no button to press.
   */
  const { rail, name, nameLang, mark }: NavigationTextProps = $props()
</script>

<NavigationEntryItem {rail} {name} {nameLang} {mark}>
  {#snippet around(label: Snippet, triggerProps: Record<string, unknown>)}
    <span {...triggerProps} class={boxClasses(rail, mark)}>
      {@render label()}
    </span>
  {/snippet}
</NavigationEntryItem>
