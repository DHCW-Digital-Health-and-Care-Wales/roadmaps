<script lang="ts">
  import { LockKeyhole } from "@lucide/svelte"
  import { createQuery } from "@tanstack/svelte-query"

  import { Skeleton } from "@/components/ui/skeleton"
  import ConnectButton from "@/features/auth/components/connect-button.svelte"
  import { useAuth } from "@/features/auth/use-auth.svelte.ts"
  import { useTranslation } from "@/i18n"

  import RefreshButton from "../components/refresh-button.svelte"
  import RoadmapsErrorState from "../components/roadmaps-error-state.svelte"
  import StatusPanel from "../components/status-panel.svelte"
  import CategoriesSection from "../families/categories-section.svelte"
  import FamiliesSection from "../families/families-section.svelte"
  import OrganisationsSection from "../families/organisations-section.svelte"
  import { useEnabledWhileConnected } from "../hooks/enabled-while-connected.svelte.ts"
  import {
    categoryListQueryOptions,
    familyListQueryOptions,
    JOIN_READ,
  } from "../hooks/roadmap-queries"
  import { useOrganisations } from "../hooks/use-organisations.svelte.ts"
  import { useRoadmaps } from "../hooks/use-roadmaps.svelte.ts"
  import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem.svelte.ts"
  import { useRoadmapRepository } from "../roadmap-repository-context.svelte.ts"
  import { useRoadmapKeys, useRoadmapScope } from "../roadmap-scope.svelte.ts"

  const TITLE_ID = "families-title"

  /**
   * `/families`: each family with its colour, names and roadmaps, which anyone connected
   * whose role may edit the lists can add to, rename or recolour (STY-133), and the
   * categories and organisations, read-only (STY-029, STY-033). Handles not connected,
   * loading and failure, as the roadmap list does. Refresh is offered once something has
   * been read: a page asking to connect has nothing to refresh.
   */
  const translation = useTranslation()
  const repository = useRoadmapRepository()
  const keys = useRoadmapKeys()
  const scope = useRoadmapScope()
  const auth = useAuth()

  const connected = $derived(auth.state.status === "connected")
  const roadmaps = useRoadmaps()
  const familiesOptions = useEnabledWhileConnected(() =>
    familyListQueryOptions(repository.current, keys.current),
  )
  const families = createQuery(familiesOptions)
  const categoriesOptions = useEnabledWhileConnected(() =>
    categoryListQueryOptions(repository.current, keys.current),
  )
  const categories = createQuery(categoriesOptions)
  const organisations = useOrganisations()

  // Read every query's fields unconditionally so `@tanstack/svelte-query` tracks them all.
  const fetching = $derived.by(() => {
    const r = roadmaps.isFetching
    const f = families.isFetching
    const c = categories.isFetching
    const o = organisations.isFetching
    return r || f || c || o
  })
  const firstError = $derived.by(() => {
    const r = roadmaps.error
    const f = families.error
    const c = categories.error
    const o = organisations.error
    return r ?? f ?? c ?? o
  })
  const problem = useRoadmapsProblem(() => firstError)
  const loaded = $derived.by(() => {
    const r = roadmaps.data
    const f = families.data
    const c = categories.data
    const o = organisations.data
    return r !== undefined &&
      f !== undefined &&
      c !== undefined &&
      o !== undefined
      ? { roadmaps: r, families: f, categories: c, organisations: o }
      : null
  })
  // Nothing was read with a session: the page asks to connect, with nothing to refresh.
  const asksToConnect = $derived.by(() => {
    const r = roadmaps.data
    const f = families.data
    const c = categories.data
    const o = organisations.data
    return (
      !connected &&
      r === undefined &&
      f === undefined &&
      c === undefined &&
      o === undefined
    )
  })

  function reload() {
    void roadmaps.refetch(JOIN_READ)
    void families.refetch(JOIN_READ)
    void categories.refetch(JOIN_READ)
    void organisations.refetch(JOIN_READ)
  }
</script>

{#snippet lockIcon()}
  <LockKeyhole />
{/snippet}

{#snippet connectAction()}
  <ConnectButton />
{/snippet}

<section aria-labelledby={TITLE_ID}>
  <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div class="flex flex-col gap-1.5">
      <h1 id={TITLE_ID} class="text-heading-xl">
        {translation.t("roadmaps.families.title")}
      </h1>
      <p class="text-pretty text-muted-foreground">
        {translation.t("roadmaps.families.description")}
      </p>
    </div>
    {#if !asksToConnect}
      <div class="shrink-0">
        <RefreshButton {fetching} onRefresh={reload} />
      </div>
    {/if}
  </div>
  <div class="mt-8 flex flex-col gap-10">
    {#if loaded}
      {#if problem.current}
        <RoadmapsErrorState
          variant="alert"
          subject="families"
          error={problem.current}
          onRetry={reload}
          retrying={fetching}
        />
      {/if}
      <!-- A form or notice belongs to its tenant: none follows the tab to another. -->
      {#key scope.current}
        <FamiliesSection
          families={loaded.families}
          roadmaps={loaded.roadmaps}
        />
      {/key}
      <CategoriesSection categories={loaded.categories} />
      <OrganisationsSection organisations={loaded.organisations} />
    {:else if asksToConnect}
      <StatusPanel
        icon={lockIcon}
        title={translation.t("roadmaps.families.title")}
        description={translation.t(
          auth.mode === "api"
            ? "roadmaps.families.connectPromptApi"
            : "roadmaps.families.connectPrompt",
        )}
        action={connectAction}
      />
    {:else if problem.current}
      <RoadmapsErrorState
        variant="panel"
        subject="families"
        error={problem.current}
        onRetry={reload}
        retrying={fetching}
      />
    {:else}
      <div role="status">
        <span class="sr-only">
          {translation.t("roadmaps.families.loading")}
        </span>
        <div aria-hidden="true" class="flex flex-col gap-3">
          <Skeleton class="h-24 w-full" />
          <Skeleton class="h-24 w-full" />
        </div>
      </div>
    {/if}
  </div>
</section>
