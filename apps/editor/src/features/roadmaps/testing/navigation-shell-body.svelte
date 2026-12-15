<script lang="ts">
  import { page } from "$app/state"

  import AppShell from "@/components/layout/app-shell.svelte"
  import LanguageSwitcher from "@/components/layout/language-switcher.svelte"
  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  import ContentText from "../components/content-text.svelte"
  import { useChangedRoadmapCount } from "../editing/pending-changes-context.svelte.ts"
  import { useRoadmaps } from "../hooks/use-roadmaps.svelte.ts"
  import type { NavigationForm } from "../navigation/navigation-entry-shared"
  import NavigationSearchBox from "../navigation/navigation-search.svelte"
  import OrganisationBand from "../navigation/organisation-band.svelte"
  import RoadmapNavigation from "../navigation/roadmap-navigation.svelte"

  const translation = useTranslation()
  const changedCount = useChangedRoadmapCount()
  const roadmaps = useRoadmaps()

  const activeId = $derived(
    (page.params as Record<string, string | undefined>).roadmapId,
  )
  const activeRoadmap = $derived(
    roadmaps.data?.find((roadmap) => roadmap.id === activeId),
  )
</script>

<AppShell unpublishedRoadmaps={changedCount.current}>
  {#snippet headerActions()}
    <LanguageSwitcher />
  {/snippet}
  {#snippet navigationHead(form: NavigationForm)}
    <OrganisationBand {form} />
  {/snippet}
  {#snippet navigationSearch(form: NavigationForm, openNavigation: () => void)}
    <NavigationSearchBox {form} onOpenNavigation={openNavigation} />
  {/snippet}
  {#snippet navigation(form: NavigationForm, openNavigation: () => void)}
    <RoadmapNavigation {form} onOpenNavigation={openNavigation} />
  {/snippet}
  {#if roadmaps.error}
    <Button
      onclick={() => {
        void roadmaps.refetch()
      }}
    >
      {translation.t("common.retry")}
    </Button>
  {:else if activeRoadmap}
    <h1><ContentText value={activeRoadmap.title} /></h1>
  {:else}
    <h1>{translation.t("roadmaps.navigation.all")}</h1>
  {/if}
</AppShell>
