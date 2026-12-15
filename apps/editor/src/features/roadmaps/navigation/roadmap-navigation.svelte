<script lang="ts" module>
  import type { NavigationForm } from "./navigation-entry-shared"

  export interface RoadmapNavigationProps {
    form: NavigationForm
    /** Opens a rail, remembered as open, for its count's circle (STY-063 S7). */
    onOpenNavigation: () => void
  }
</script>

<script lang="ts">
  import { page } from "$app/state"
  import {
    ChevronsDownUp,
    ChevronsUpDown,
    Globe,
    LayoutGrid,
    Users,
  } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { TooltipProvider } from "@/components/ui/tooltip"
  import { useTranslation } from "@/i18n"

  import { usePendingChanges } from "../editing/pending-changes-context.svelte.ts"
  import { namesFamilies } from "../group-roadmaps"
  import NavigationButton from "./navigation-button.svelte"
  import NavigationLink from "./navigation-link.svelte"
  import { useNavigationSearch } from "./navigation-search-context.svelte.ts"
  import NavigationText from "./navigation-text.svelte"
  import RoadmapGroupLinks from "./roadmap-group-links.svelte"
  import { useWorkspaceLinks } from "./workspace-links.svelte.ts"

  /**
   * The shell's destinations (STY-054): all the roadmaps, each roadmap grouped by family
   * as the list groups them (D3), with its colour, the families, categories and
   * organisations, and in API mode the tenant's members (STY-113 D3). The current page is
   * marked, to sight and to a screen reader (S3). Until the roadmaps are read (not
   * connected, loading, or a list that failed), it offers the pages alone, which say why
   * there is nothing to show (S4). Folded to a rail, each shows as an icon or a roadmap's
   * initials (`NavigationLink`).
   */
  const { form, onOpenNavigation }: RoadmapNavigationProps = $props()

  const translation = useTranslation()
  const links = useWorkspaceLinks()
  const search = useNavigationSearch()
  const pending = usePendingChanges()

  const groups = $derived(search.groups ?? [])
  const rail = $derived(form === "rail")
  const named = $derived(namesFamilies(groups))
  const searched = $derived(!rail && search.key !== "")
  const narrowed = $derived(searched || (!rail && search.onlyChanged))
  const listed = $derived(narrowed ? search.found : groups)
  // Only the whole list in full has families to close, where there are some and they have
  // names.
  const foldable = $derived(!rail && !narrowed && named && groups.length > 0)
  const changed = $derived(new Set(pending.current.changes.keys()))
  const currentId = $derived(
    (page.params as Record<string, string | undefined>).roadmapId,
  )
  // Where the count leads while one roadmap has changes, and it is not the page open.
  const soleChangedId = $derived(
    changed.size === 1
      ? groups
          .flatMap((group) => group.roadmaps)
          .find((roadmap) => changed.has(roadmap.id))?.id
      : undefined,
  )
  const leadsTo = $derived(
    soleChangedId === currentId ? undefined : soleChangedId,
  )
  const narrows = $derived(search.groups !== null && changed.size >= 2)
  const countLabel = $derived(
    translation.t("layout.navigation.unpublished", { count: changed.size }),
  )

  let countButtonEl = $state<HTMLButtonElement | null>(null)
  $effect(() => {
    if (!rail && narrows && countButtonEl && search.takeFocusRequest("count")) {
      countButtonEl.focus()
    }
  })

  function pressCount() {
    if (rail) {
      // The circle always opens the navigation narrowed, with focus on the count (S7).
      search.requestFocus("count")
      search.showChanged()
      onOpenNavigation()
    } else if (search.onlyChanged) {
      search.showEveryRoadmap()
    } else {
      search.showChanged()
    }
  }
</script>

{#snippet destinations()}
  <div>
    <ul class="flex flex-col gap-1">
      <NavigationLink
        href={links.current.home}
        {rail}
        name={translation.t("roadmaps.navigation.all")}
        mark={{ icon: LayoutGrid }}
      />
    </ul>
    {#if changed.size > 0}
      <ul class="mt-1 flex flex-col gap-1">
        {#if narrows}
          <NavigationButton
            bind:ref={countButtonEl}
            {rail}
            name={countLabel}
            mark={{ count: changed.size, narrows }}
            pressed={rail ? undefined : search.onlyChanged}
            onPress={pressCount}
          />
        {:else if leadsTo === undefined}
          <NavigationText
            {rail}
            name={countLabel}
            mark={{ count: changed.size, narrows }}
          />
        {:else}
          <NavigationLink
            href={links.current.roadmap(leadsTo)}
            {rail}
            name={countLabel}
            mark={{ count: changed.size, narrows }}
          />
        {/if}
      </ul>
    {/if}
  </div>

  {#if searched && listed.length === 0}
    <p class="px-2 text-body-xs wrap-anywhere">
      {translation.t("roadmaps.navigation.search.noMatch", {
        query: search.query.trim(),
      })}
    </p>
  {:else}
    {#if foldable}
      <div class="-mb-2 flex justify-end">
        <Button
          variant="navigation"
          size="sm"
          aria-label={translation.t(
            search.allClosed
              ? "roadmaps.navigation.families.openAllName"
              : "roadmaps.navigation.families.closeAllName",
          )}
          onclick={search.toggleAllFamilies}
        >
          {#if search.allClosed}
            <ChevronsUpDown aria-hidden="true" />
          {:else}
            <ChevronsDownUp aria-hidden="true" />
          {/if}
          {translation.t(
            search.allClosed
              ? "roadmaps.navigation.families.openAll"
              : "roadmaps.navigation.families.closeAll",
          )}
        </Button>
      </div>
    {/if}
    {#each listed as group (group.key)}
      <RoadmapGroupLinks
        {group}
        {named}
        {rail}
        {changed}
        searchKey={searched ? search.key : ""}
        closable={foldable}
        closed={foldable && search.closed.has(group.key)}
        onToggle={() => {
          search.toggleFamily(group.key)
        }}
      />
    {/each}
  {/if}

  <ul class="flex flex-col gap-1 border-t border-sidebar-border pt-3">
    <NavigationLink
      href={links.current.families}
      {rail}
      name={translation.t("roadmaps.familiesLink")}
      mark={{ icon: Globe }}
    />
    <!-- A tenant's members, beneath the families (STY-113 D3): API mode alone. -->
    {#if "members" in links.current}
      <NavigationLink
        href={links.current.members}
        {rail}
        name={translation.t("members.link")}
        mark={{ icon: Users }}
      />
    {/if}
  </ul>
{/snippet}

<!-- In a rail, moving between tooltips shows the next at once. -->
{#if rail}
  <TooltipProvider>
    {@render destinations()}
  </TooltipProvider>
{:else}
  {@render destinations()}
{/if}
