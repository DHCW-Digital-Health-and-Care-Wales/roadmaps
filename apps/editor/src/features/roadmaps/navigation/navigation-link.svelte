<script lang="ts" module>
  import type { ResolvedPathname } from "$app/types"
  import type { HTMLAnchorAttributes } from "svelte/elements"

  import type { NavigationEntryShape } from "./navigation-entry-shared"

  export interface NavigationLinkProps
    extends
      Omit<HTMLAnchorAttributes, "children" | "class" | "href">,
      NavigationEntryShape {
    href: ResolvedPathname
  }
</script>

<script lang="ts">
  import { page } from "$app/state"
  import type { Snippet } from "svelte"

  import { isActiveRoutePath, parseHashRouteUrl } from "@/lib/hash-route-url"

  import NavigationEntryItem from "./navigation-entry-item.svelte"
  import { linkClasses } from "./navigation-entry-shared"

  /**
   * One destination of the shell's navigation, in its list's entry: its mark and name in
   * full; in a rail its mark, with its name in a tooltip as it is pointed at or focused.
   * Marks the current page with `aria-current="page"`; `entryClasses` on its `<li>`
   * carries the active background so `focus-visible:focus-fill` stays visible (ADR-010).
   */
  const {
    href,
    rail,
    name,
    nameLang,
    mark,
    ...anchorProps
  }: NavigationLinkProps = $props()

  const isCurrent = $derived(
    isActiveRoutePath(parseHashRouteUrl(page.url).pathname, href),
  )
</script>

<NavigationEntryItem {rail} {name} {nameLang} {mark}>
  {#snippet around(label: Snippet, triggerProps: Record<string, unknown>)}
    <a
      {...triggerProps}
      {...anchorProps}
      {href}
      aria-current={isCurrent ? "page" : undefined}
      class={linkClasses(rail, mark)}
    >
      {@render label()}
    </a>
  {/snippet}
</NavigationEntryItem>
