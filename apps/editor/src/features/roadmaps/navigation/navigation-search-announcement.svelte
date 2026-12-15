<script lang="ts">
  import type { NavigationSearchAnnouncementState } from "./navigation-search-context.svelte.ts"

  interface Props {
    said: NavigationSearchAnnouncementState
  }

  /**
   * Polite live region for `provideNavigationSearch()`: always in the page, as the drawer
   * the search may be in is not.
   */
  const { said }: Props = $props()
</script>

<div aria-live="polite" aria-atomic="true" class="sr-only">
  <!-- Keyed by each saying, so words said again are new to a screen reader. -->
  {#key said.times}
    <span>{said.text}</span>
  {/key}
</div>
