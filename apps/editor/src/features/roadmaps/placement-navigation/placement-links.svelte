<script lang="ts" module>
  import type { PlacementNavigation } from "./use-placement-navigation.svelte.ts"

  export interface PlacementLinksProps {
    navigation: PlacementNavigation
    class?: string | undefined
  }
</script>

<script lang="ts">
  import { page } from "$app/state"

  import { useTranslation } from "@/i18n"
  import { parseHashRouteUrl } from "@/lib/hash-route-url"
  import { resolveHashPath } from "@/lib/resolve-route"
  import { cn } from "@/lib/utils"

  import JumpTargetLabel from "./jump-target-label.svelte"

  /**
   * A row of links to the page's jump targets, the jump control from a tablet's width,
   * under the header's details at the top and under the title once stuck (STY-065 S6),
   * each with its count and pending mark, the current one bold and underlined (STY-053
   * S2, S3). It starts on the page's left edge, over a rule. Short of room, as in Cymraeg
   * on a tablet, the links wrap onto another line, so none passes the edge. A link jumps
   * without changing the address, as the skip link does (D8, ADR-004); its address is the
   * page's own, since the router owns the fragment, so one opened in a new tab opens the
   * roadmap.
   */
  const { navigation, class: className }: PlacementLinksProps = $props()

  const translation = useTranslation()
  const here = $derived.by(() => {
    const current = parseHashRouteUrl(page.url)
    return resolveHashPath(current.pathname, current.search)
  })
</script>

<nav
  aria-label={translation.t("roadmaps.jumpTo.links")}
  class={cn("border-b", className)}
>
  <!-- The first link's text, not its padding, starts on the page's edge. -->
  <ul class="-mx-2.5 flex flex-wrap gap-1">
    {#each navigation.summaries as summary (summary.target)}
      {@const isCurrent = summary.target === navigation.current}
      <li class="flex">
        <a
          href={here}
          aria-current={isCurrent ? "location" : undefined}
          class={cn(
            "flex items-center gap-1.5 border-b-4 border-transparent px-2.5 py-1.5 text-body-xs whitespace-nowrap text-foreground outline-none focus-visible:focus-link [&>svg]:size-4 [&>svg]:shrink-0",
            isCurrent && "border-primary font-bold",
          )}
          onclick={(event: MouseEvent) => {
            // Jump without navigating: the address stays the page's.
            event.preventDefault()
            navigation.jump(summary.target)
          }}
        >
          <JumpTargetLabel {summary} />
        </a>
      </li>
    {/each}
  </ul>
</nav>
