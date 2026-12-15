<script lang="ts">
  import type { Snippet } from "svelte"

  import AppShell from "@/components/layout/app-shell.svelte"
  import AuthNotice from "@/features/auth/components/auth-notice.svelte"
  import { provideRoadmapListView } from "@/features/roadmaps/list-view/roadmap-list-view-context.svelte.ts"
  import type { NavigationForm } from "@/features/roadmaps/navigation/navigation-entry-shared"
  import NavigationSearchAnnouncement from "@/features/roadmaps/navigation/navigation-search-announcement.svelte"
  import { provideNavigationSearch } from "@/features/roadmaps/navigation/navigation-search-context.svelte.ts"
  import NavigationSearchBox from "@/features/roadmaps/navigation/navigation-search.svelte"
  import OrganisationBand from "@/features/roadmaps/navigation/organisation-band.svelte"
  import RoadmapNavigation from "@/features/roadmaps/navigation/roadmap-navigation.svelte"

  interface Props {
    headerActions: Snippet
    unpublishedRoadmaps: number
    children: Snippet
  }

  /**
   * A tenant's workspace, or Sheets mode's: the navigation beside the page. What the
   * navigation and the roadmap list hold between pages lives here, so leaving the frame,
   * as signing out does, lets it go.
   */
  const { headerActions, unpublishedRoadmaps, children }: Props = $props()

  const search = provideNavigationSearch()
  provideRoadmapListView()
</script>

{#snippet navigation(form: NavigationForm, openNavigation: () => void)}
  <RoadmapNavigation {form} onOpenNavigation={openNavigation} />
{/snippet}

{#snippet navigationSearch(form: NavigationForm, openNavigation: () => void)}
  <NavigationSearchBox {form} onOpenNavigation={openNavigation} />
{/snippet}

{#snippet navigationHead(form: NavigationForm)}
  <OrganisationBand {form} />
{/snippet}

<AppShell
  {headerActions}
  {navigation}
  {navigationSearch}
  {navigationHead}
  {unpublishedRoadmaps}
>
  <AuthNotice />
  {@render children()}
</AppShell>
<NavigationSearchAnnouncement said={search.said} />
