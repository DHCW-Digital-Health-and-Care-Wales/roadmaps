<script lang="ts">
  import { Plus } from "@lucide/svelte"
  import { untrack } from "svelte"

  import { Button } from "@/components/ui/button"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { useAuth } from "@/features/auth/use-auth.svelte.ts"
  import { useTenantPermission } from "@/features/auth/use-tenant-permission.svelte.ts"
  import { useTranslation } from "@/i18n"
  import type { ElementGetter } from "@/lib/first-mounted"

  import AssignedRoadmaps from "../components/assigned-roadmaps.svelte"
  import RefreshButton from "../components/refresh-button.svelte"
  import RoadmapGridSkeleton from "../components/roadmap-grid-skeleton.svelte"
  import RoadmapGroups from "../components/roadmap-groups.svelte"
  import RoadmapsEmptyState from "../components/roadmaps-empty-state.svelte"
  import RoadmapsErrorState from "../components/roadmaps-error-state.svelte"
  import SegmentedSwitch from "../components/segmented-switch.svelte"
  import RoadmapDialog from "../dialogs/roadmap-dialog.svelte"
  import type { ElementBox } from "../editing/editable-item-types"
  import { useOpenAddedRoadmap } from "../hooks/use-added-roadmap.svelte.ts"
  import { useRoadmapsWithLeads } from "../hooks/use-roadmaps-with-leads.svelte.ts"
  import { useRoadmapListView } from "../list-view/roadmap-list-view-context.svelte.ts"
  import { useRoadmapScope } from "../roadmap-scope.svelte.ts"

  const TITLE_ID = "roadmaps-title"

  /**
   * The home page once there is (or was) a session: the roadmaps with loading, empty,
   * error and expired states under a title and the count, with "Add a roadmap" (once the
   * list has loaded; it opens the roadmap dialog and then the roadmap it added, STY-041)
   * and Refresh on one row (STY-058), at the end of the title's row from 640px (STY-196
   * S1, S8). In API mode the title is "Roadmaps", as the list is the organisation's, and
   * to a Product Lead a switch under it chooses between every roadmap, those they may edit
   * tagged, and only those (`AssignedRoadmaps`), the choice kept between pages
   * (`useRoadmapListView`). While expired, roadmaps loaded earlier
   * stay visible under a Reconnect prompt and nothing refetches until the user reconnects;
   * Refresh and "Add a roadmap" ask to reconnect first, then carry on (STY-057). In API
   * mode, "Add a roadmap" is offered only to a member whose role may create roadmaps
   * (STY-129 S4); the API refuses anyone else's write. In API mode each card names its
   * assigned leads, read beside the roadmaps (`useRoadmapsWithLeads`), and Refresh reads
   * both; a failure to read the leads is an alert of its own, only where roadmaps are
   * listed and the roadmaps have none (STY-170 S2, S4).
   */
  const translation = useTranslation()
  const auth = useAuth()
  const list = useRoadmapsWithLeads()
  const listView = useRoadmapListView()
  const scope = useRoadmapScope()
  const mayAdd = useTenantPermission(() => scope.current, "roadmaps:create")
  const openAdded = useOpenAddedRoadmap()
  const assignedButtonId = $props.id()

  const allButtonRef: ElementBox<HTMLButtonElement> = { current: null }
  let adding = $state(false)
  let seenScope: string | null = untrack(() => scope.current)
  $effect.pre(() => {
    const current = scope.current
    if (current !== seenScope) {
      seenScope = current
      adding = false
    }
  })
  // The "Add a roadmap" button clicked, of the two an empty list shows: where focus
  // returns as the dialog closes (DEF-008). The one beside Refresh stands in for the
  // panel's, which a read can remove while the dialog is open.
  let clickedEl: HTMLElement | null = null
  let toolbarAddEl = $state.raw<HTMLButtonElement | null>(null)
  // Read when the dialog restores focus, after its closing animation: a read that lands
  // meanwhile can remove the button that was clicked.
  const opener: ElementGetter = () =>
    clickedEl?.isConnected ? clickedEl : toolbarAddEl

  const roadmaps = $derived(list.roadmaps)
  const problem = $derived(list.problem)
  const leads = $derived(list.leads)
  const unpublished = $derived(
    roadmaps?.filter(({ published }) => !published).length ?? 0,
  )
  // Those the reader may edit, a roadmap whose access goes leaving at once (STY-170 D16).
  const assigned = $derived(roadmaps?.filter(({ canEdit }) => canEdit) ?? [])
  // The choice of view needs roadmaps to choose among (STY-196 S3).
  const switchShows = $derived(
    listView.offered && roadmaps !== undefined && roadmaps.length > 0,
  )

  const add = useSessionAction(() => {
    adding = true
  })

  function handleAddClick(
    event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement },
  ) {
    clickedEl = event.currentTarget
    add(event.currentTarget)
  }
</script>

{#snippet emptyAddAction()}
  <Button onclick={handleAddClick}>
    <Plus data-icon="inline-start" aria-hidden="true" />
    {translation.t("roadmaps.add.title")}
  </Button>
{/snippet}

<section aria-labelledby={TITLE_ID}>
  <div class="flex flex-col gap-4">
    <div
      class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"
    >
      <div class="flex flex-col gap-1.5">
        <h1 id={TITLE_ID} class="text-heading-xl">
          {translation.t(
            auth.mode === "api" ? "roadmaps.titleApi" : "roadmaps.title",
          )}
        </h1>
        {#if roadmaps && roadmaps.length > 0}
          <p class="text-body-xs text-muted-foreground tabular-nums">
            {unpublished > 0
              ? translation.t("roadmaps.countWithUnpublished", {
                  total: roadmaps.length,
                  unpublished,
                })
              : translation.t("roadmaps.count", { count: roadmaps.length })}
          </p>
        {/if}
      </div>
      <!-- Wraps before the page would scroll sideways: the Welsh is the longer. -->
      <div class="flex flex-wrap items-center gap-3 sm:shrink-0">
        {#if roadmaps && mayAdd.current}
          <Button bind:ref={toolbarAddEl} onclick={handleAddClick}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {translation.t("roadmaps.add.title")}
          </Button>
        {/if}
        <RefreshButton fetching={list.refreshing} onRefresh={list.refresh} />
      </div>
    </div>
    {#if switchShows && roadmaps}
      <SegmentedSwitch
        label={translation.t("roadmaps.listView.label")}
        size="sm"
        value={listView.view}
        onChoose={listView.choose}
        choices={[
          {
            value: "all",
            label: translation.t("roadmaps.listView.all", {
              total: roadmaps.length,
            }),
            ref: allButtonRef,
          },
          {
            value: "assigned",
            label: translation.t("roadmaps.listView.assigned", {
              total: assigned.length,
            }),
            id: assignedButtonId,
          },
        ]}
      />
    {/if}
  </div>

  <div class="mt-8 flex flex-col gap-4">
    {#if roadmaps}
      {#if problem}
        <RoadmapsErrorState
          variant="alert"
          error={problem}
          onRetry={list.retry}
          retrying={list.fetching}
        />
      {/if}
      <!-- Only where cards would name the leads (STY-170 S4). -->
      {#if leads?.problem && roadmaps.length > 0}
        <RoadmapsErrorState
          variant="alert"
          subject="assignments"
          error={leads.problem}
          onRetry={leads.retry}
          retrying={leads.fetching}
        />
      {/if}
      {#if roadmaps.length === 0}
        <RoadmapsEmptyState
          action={mayAdd.current ? emptyAddAction : undefined}
        />
      {:else if switchShows && listView.view === "assigned"}
        <AssignedRoadmaps
          roadmaps={assigned}
          labelledBy={assignedButtonId}
          mayAdd={mayAdd.current}
          onShowAll={() => {
            listView.choose("all")
            allButtonRef.current?.focus()
          }}
          leadsOf={leads?.of}
        />
      {:else}
        <RoadmapGroups
          {roadmaps}
          tagsAssigned={switchShows}
          leadsOf={leads?.of}
        />
      {/if}
    {:else if problem}
      <RoadmapsErrorState
        variant="panel"
        error={problem}
        onRetry={list.retry}
        retrying={list.fetching}
      />
    {:else}
      <RoadmapGridSkeleton />
    {/if}
  </div>
  <!--
    Only the buttons are gated: a form already open stays, with what was typed,
    though a session check finds the role lost roadmaps:create (STY-129 S4).
  -->
  {#if roadmaps}
    <!-- A form belongs to its tenant: switching tenants never carries it across. -->
    {#key scope.current}
      {@const dialogScope = scope.current}
      <RoadmapDialog
        open={adding}
        {opener}
        {roadmaps}
        onAdded={openAdded}
        onClose={() => {
          if (scope.current === dialogScope) adding = false
        }}
      />
    {/key}
  {/if}
</section>
