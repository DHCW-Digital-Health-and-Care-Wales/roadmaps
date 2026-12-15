<script lang="ts">
  import { page } from "$app/state"
  import { LockKeyhole, MapPinOff } from "@lucide/svelte"

  import { buttonVariants } from "@/components/ui/button"
  import { Skeleton } from "@/components/ui/skeleton"
  import ConnectButton from "@/features/auth/components/connect-button.svelte"
  import { useAuth } from "@/features/auth/use-auth.svelte.ts"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import RoadmapsErrorState from "../components/roadmaps-error-state.svelte"
  import StatusPanel from "../components/status-panel.svelte"
  import { usePendingChanges } from "../editing/pending-changes-context.svelte.ts"
  import { useRoadmap } from "../hooks/use-roadmaps.svelte.ts"
  import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem.svelte.ts"
  import { useWorkspaceLinks } from "../navigation/workspace-links.svelte.ts"
  import { useRoadmapScope } from "../roadmap-scope.svelte.ts"
  import RoadmapView from "./roadmap-view.svelte"

  interface RoadmapDetailPageProps {
    roadmapId?: string | undefined
  }

  /**
   * `/roadmaps/[roadmapId]`: the roadmap, found in the cached or freshly loaded list, with
   * its items. Handles not connected, loading, failure and unknown ids, for the list and
   * for the items.
   */
  const { roadmapId: propRoadmapId }: RoadmapDetailPageProps = $props()

  const translation = useTranslation()
  const links = useWorkspaceLinks()
  const auth = useAuth()
  const scope = useRoadmapScope()
  const snapshot = usePendingChanges()

  const roadmapId = $derived(
    propRoadmapId ??
      (page.params as Record<string, string | undefined>).roadmapId ??
      "",
  )
  const connected = $derived(auth.state.status === "connected")
  const roadmapQuery = useRoadmap(() => roadmapId)

  // Read query fields unconditionally so `@tanstack/svelte-query` tracks the observer.
  const roadmap = $derived(roadmapQuery.data)
  const queryError = $derived(roadmapQuery.error)
  const isFetching = $derived(roadmapQuery.isFetching)
  const problem = useRoadmapsProblem(() => queryError)
  // Its pending changes went with it (STY-026 S6).
  const removed = $derived(snapshot.current.removed.has(roadmapId))

  function retry() {
    void roadmapQuery.refetch()
  }
</script>

{#snippet notFoundIcon()}
  <MapPinOff />
{/snippet}

{#snippet backAction()}
  <a
    href={links.current.home}
    class={cn(buttonVariants({ variant: "secondary" }))}
  >
    {translation.t("roadmaps.detail.back")}
  </a>
{/snippet}

{#snippet lockIcon()}
  <LockKeyhole />
{/snippet}

{#snippet connectAction()}
  <ConnectButton />
{/snippet}

<section>
  {#if roadmap && !removed}
    <!--
      The view's state (dialog, outcome notice) is one roadmap's: another starts
      afresh, as does one with the same id in another tenant (STY-142 S2).
    -->
    {#key `${scope.current ?? ""}/${roadmap.id}`}
      <RoadmapView
        {roadmap}
        listProblem={problem.current}
        listFetching={isFetching}
        refetchList={roadmapQuery.refetch}
      />
    {/key}
  {:else if (roadmap === null && !problem.current) || removed}
    <!--
      Missing from a list that is current, or found gone by a publish (even if the list
      could not be read again after it): it really is gone.
    -->
    <StatusPanel
      icon={notFoundIcon}
      title={translation.t("roadmaps.detail.notFoundTitle")}
      titleAs="h1"
      description={translation.t(
        removed
          ? "roadmaps.detail.removedDescription"
          : "roadmaps.detail.notFoundDescription",
      )}
      action={backAction}
    />
  {:else if roadmap === undefined && !connected}
    <!-- Nothing loaded with a session yet (e.g. opened from a bookmark): ask to connect. -->
    <StatusPanel
      icon={lockIcon}
      title={translation.t("roadmaps.detail.title")}
      titleAs="h1"
      description={translation.t(
        auth.mode === "api"
          ? "roadmaps.detail.connectPromptApi"
          : "roadmaps.detail.connectPrompt",
      )}
      action={connectAction}
    />
  {:else if problem.current}
    <RoadmapsErrorState
      variant="panel"
      titleAs="h1"
      error={problem.current}
      onRetry={retry}
      retrying={isFetching}
    />
  {:else}
    <div role="status">
      <span class="sr-only">{translation.t("common.loading")}</span>
      <div aria-hidden="true" class="flex flex-col gap-3 pt-1.5">
        <Skeleton class="h-6 w-64 max-w-full" />
        <Skeleton class="h-4 w-80 max-w-full" />
      </div>
    </div>
  {/if}
</section>
