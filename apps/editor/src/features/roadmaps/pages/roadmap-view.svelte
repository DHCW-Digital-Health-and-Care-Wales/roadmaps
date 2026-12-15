<script lang="ts">
  import type { RefetchOptions } from "@tanstack/svelte-query"
  import { MediaQuery } from "svelte/reactivity"

  import { Skeleton } from "@/components/ui/skeleton"
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import { useTranslation } from "@/i18n"
  import type { AppError } from "@/lib/errors"
  import { TABLET_WIDTH } from "@/lib/media-queries"

  import AddedRoadmapNotice from "../components/added-roadmap-notice.svelte"
  import AssignedLeads from "../components/assigned-leads.svelte"
  import AssignedLeadsPanel from "../components/assigned-leads-panel.svelte"
  import CardGrid from "../components/card-grid.svelte"
  import CompactList from "../components/compact-list.svelte"
  import ItemsViewSwitch from "../components/items-view-switch.svelte"
  import LeftRoadmapNotice from "../components/left-roadmap-notice.svelte"
  import MatchListsAction from "../components/match-lists-action.svelte"
  import RoadmapHeader from "../components/roadmap-header.svelte"
  import RoadmapItems from "../components/roadmap-items.svelte"
  import RoadmapsErrorState from "../components/roadmaps-error-state.svelte"
  import RoadmapDialog from "../dialogs/roadmap-dialog.svelte"
  import EditableProductDetails from "../editing/editable-product-details.svelte"
  import { useMovedMark } from "../editing/moved-mark.svelte.ts"
  import { groupPageItems, usePageItems } from "../editing/page-items.svelte.ts"
  import {
    applyRoadmapChanges,
    countChanges,
    hasChoiceChange,
  } from "../editing/pending-changes"
  import { useRoadmapChanges } from "../editing/pending-changes-context.svelte.ts"
  import { publishAction } from "../editing/pending-changes-store"
  import RoadmapPublishing from "../editing/roadmap-publishing.svelte"
  import { useItemDialog } from "../editing/use-item-dialog.svelte.ts"
  import { usePublishedState } from "../editing/use-published-state.svelte.ts"
  import { useRoadmapEdit } from "../editing/use-roadmap-edit.svelte.ts"
  import { hasGroupedItems } from "../group-roadmap-items"
  import { JOIN_READ } from "../hooks/roadmap-queries"
  import { useAddedRoadmapNotice } from "../hooks/use-added-roadmap.svelte.ts"
  import {
    type ItemsView,
    useItemsView,
  } from "../hooks/use-items-view.svelte.ts"
  import { useLeadsPanel } from "../hooks/use-leads-panel.svelte.ts"
  import { useOrganisations } from "../hooks/use-organisations.svelte.ts"
  import {
    isRoadmapGone,
    useRoadmapItems,
  } from "../hooks/use-roadmap-items.svelte.ts"
  import { useRoadmapLeads } from "../hooks/use-roadmap-leads.svelte.ts"
  import { useRoadmapLists } from "../hooks/use-roadmap-lists.svelte.ts"
  import { useRoadmapsProblem } from "../hooks/use-roadmaps-problem.svelte.ts"
  import type { JumpTarget } from "../placement-navigation/jump-targets"
  import { usePlacementNavigation } from "../placement-navigation/use-placement-navigation.svelte.ts"
  import { useRoadmapScope } from "../roadmap-scope.svelte.ts"

  interface RoadmapViewProps {
    roadmap: Roadmap
    /** Why the list the roadmap came from may be out of date, if it may. */
    listProblem: AppError | null
    listFetching: boolean
    refetchList: (options?: RefetchOptions) => Promise<unknown>
  }

  /**
   * A listed roadmap: its header block, with its actions, its facts and product details
   * and, once its items are shown, the placement navigation, which sticks as the page
   * scrolls (STY-052, STY-060, STY-065), a notice when it was just added
   * (STY-041 S5), then its items, each showing its pending English (STY-025). At the
   * foot of the screen, what publishing or unpublishing it came to (STY-035, STY-052 D21)
   * and its pending changes with Publish. The title stays whatever happens to the items.
   * It holds the page's one item dialog, which "Add an item" and each item's Edit open,
   * and its roadmap dialog, which the product details' Edit and More open. The items
   * show in the view last chosen on this device, chosen from a tablet's width by the
   * switch at the end of the first section's heading row, or More's once stuck, while
   * the items show under their headings, and a view chosen keeps the placement the page
   * was in at the top of the screen (STY-067 S3, S11). It holds the moved mark too, which
   * any move sets, the dialog's included (STY-071).
   */
  const { roadmap, listProblem, listFetching, refetchList }: RoadmapViewProps =
    $props()

  const translation = useTranslation()
  const changes = useRoadmapChanges(() => roadmap.id)
  // The same queries the items area and the form read, for the page's Refresh.
  const items = useRoadmapItems(() => roadmap.id)
  const organisations = useOrganisations()
  const lists = useRoadmapLists(() => hasChoiceChange(changes.current))
  const scope = useRoadmapScope()
  const leads = useRoadmapLeads(
    () => roadmap,
    () => listFetching,
  )
  const leadsPanel = useLeadsPanel(() => leads.canManageLeads)

  // Says the person unassigned themselves, until dismissed: this roadmap's page only, as
  // the view is keyed by tenant and roadmap (D7).
  let left = $state.raw<{ discarded: boolean } | null>(null)
  let headingEl = $state.raw<HTMLHeadingElement | null>(null)
  let addItemButtonEl = $state.raw<HTMLButtonElement | null>(null)

  // Read query fields unconditionally so `@tanstack/svelte-query` tracks every observer.
  const itemsData = $derived(items.data)
  const itemsUpdatedAt = $derived(items.dataUpdatedAt)
  const organisationsData = $derived(organisations.data)
  const itemsAndOrgsFetching = $derived.by(() => {
    const i = items.isFetching
    const o = organisations.isFetching
    return i || o
  })
  const itemsAndOrgsError = $derived.by(() => {
    const i = items.error
    const o = organisations.error
    return i ?? o
  })
  const itemsProblem = useRoadmapsProblem(() => itemsAndOrgsError)
  const itemsExpired = $derived(
    itemsProblem.current?.kind === "unauthenticated",
  )
  // The list is read again and the page then says the roadmap is not found.
  const itemsGone = $derived(isRoadmapGone(items.error))

  const shown = $derived(
    applyRoadmapChanges(roadmap, changes.current, lists.lists),
  )
  const publishedState = usePublishedState(
    () => roadmap,
    () => itemsData,
  )
  const pageItems = usePageItems(
    () => roadmap.id,
    () => itemsData,
  )
  const groups = $derived(groupPageItems(pageItems.current))
  const navigation = usePlacementNavigation(
    () => groups,
    () => changes.current?.orders ?? [],
  )
  const itemsView = useItemsView()
  const tablet = new MediaQuery(TABLET_WIDTH)

  // The placement the page was in as another view was chosen, until it is drawn: set
  // only by a change of view, so the effect's other runs find none.
  let keptInView: { view: ItemsView; target: JumpTarget } | null = null
  function chooseView(view: ItemsView) {
    if (view === itemsView.current) return
    keptInView = navigation.current
      ? { view, target: navigation.current }
      : null
    itemsView.choose(view)
  }

  $effect(() => {
    if (keptInView?.view !== itemsView.current) return
    const { target } = keptInView
    keptInView = null
    navigation.align(target)
  })

  // As the items area shows its placements, each with a heading to jump to: once both
  // reads are in, with an item to show.
  const placementsShown = $derived(
    itemsData !== undefined &&
      organisationsData !== undefined &&
      hasGroupedItems(groups),
  )

  const roadmapEdit = useRoadmapEdit(
    () => roadmap,
    () => shown,
  )
  const movedMark = useMovedMark(() => ({
    roadmapId: roadmap.id,
    items: itemsData,
    readAt: itemsUpdatedAt,
    pageItems: pageItems.current,
    groups,
  }))
  const itemDialog = useItemDialog(() => ({
    roadmap,
    items: itemsData,
    organisations: organisationsData,
    pageItems: pageItems.current,
    addItemButton: () => addItemButtonEl,
    onMoved: movedMark.moved,
  }))

  // The page's own "Add an item" is always there, where a removed item's card is not.
  function focusAddItem() {
    addItemButtonEl?.focus()
  }

  const addedNotice = useAddedRoadmapNotice(() => roadmap)

  function retryList() {
    void refetchList()
  }

  function retryItems() {
    // Only the reads that failed: a good one has nothing to repeat.
    if (items.error) void items.refetch()
    if (organisations.error) void organisations.refetch()
  }

  function refresh() {
    // The lists, where any part of the page needs them, are read again too.
    void lists.refetch()
    void refetchList(JOIN_READ)
    void items.refetch(JOIN_READ)
    void organisations.refetch(JOIN_READ)
    leads.refetch(JOIN_READ)
  }

  function showLeads(from: HTMLElement | null) {
    leadsPanel.open(from)
    // Cached leads show meanwhile; a co-lead's latest change shows once read (D10).
    leads.refetch(JOIN_READ)
  }
</script>

{#snippet headerDetails()}
  <EditableProductDetails {roadmap} {shown} onEdit={roadmapEdit.open} />
{/snippet}

{#snippet headerAccess()}
  <AssignedLeads {roadmap} {leads} />
{/snippet}

{#snippet headingViewSwitch()}
  <ItemsViewSwitch
    view={itemsView.current}
    onChoose={chooseView}
    single={false}
    size="sm"
  />
{/snippet}

{#snippet itemsSkeleton(view: ItemsView)}
  <div role="status">
    <span class="sr-only">{translation.t("roadmaps.items.loading")}</span>
    <div aria-hidden="true" class="flex flex-col gap-3">
      <Skeleton class="h-6 w-32" />
      {#if view === "compact"}
        <CompactList>
          {#each [0, 1, 2] as index (index)}
            <li
              class="flex min-h-12 items-center gap-3 border-t px-3 py-2 first:border-t-0"
            >
              <Skeleton class="size-4" />
              <Skeleton class="h-4 w-2/5" />
              <Skeleton class="h-3 flex-1" />
            </li>
          {/each}
        </CompactList>
      {:else}
        <CardGrid>
          {#each [0, 1, 2] as index (index)}
            <li
              class="flex flex-col gap-2.5 border bg-card p-4 shadow-card-bar"
            >
              <Skeleton class="h-4 w-3/5" />
              <Skeleton class="h-3 w-full" />
              <Skeleton class="h-3 w-4/5" />
            </li>
          {/each}
        </CardGrid>
      {/if}
    </div>
  </div>
{/snippet}

<div class="flex flex-col gap-8">
  <div class="flex flex-col gap-6">
    <!-- Shown from cache: say so when it may be out of date. -->
    {#if listProblem}
      <RoadmapsErrorState
        variant="alert"
        error={listProblem}
        onRetry={retryList}
        retrying={listFetching}
      />
    {/if}
    {#if left}
      <LeftRoadmapNotice
        title={shown.title}
        discarded={left.discarded}
        viewOnly={!roadmap.canEdit}
        onDismiss={() => {
          left = null
          headingEl?.focus()
        }}
      />
    {/if}
    <RoadmapHeader
      {roadmap}
      title={shown.title}
      titleChanged={Boolean(changes.current?.roadmap.title)}
      bind:heading={headingEl}
      {publishedState}
      details={headerDetails}
      access={headerAccess}
      assignedLeads={leads.canManageLeads
        ? { count: leads.leads?.length, onShow: showLeads }
        : undefined}
      onEditRoadmap={roadmapEdit.open}
      fetching={listFetching || itemsAndOrgsFetching || leads.fetching}
      onRefresh={refresh}
      bind:addItemButton={addItemButtonEl}
      canAddItem={itemDialog.canAdd}
      onAddItem={() => {
        itemDialog.add()
      }}
      navigation={placementsShown ? navigation : undefined}
      itemsView={itemsView.current}
      onChooseView={chooseView}
    />
    <!--
      Next in the page's order, where it stays on a short screen: elsewhere it
      pins to the foot (STY-052 S6).
    -->
    <RoadmapPublishing
      {roadmap}
      pageItems={pageItems.current}
      heading={() => headingEl}
      {publishedState}
      title={shown.title}
    />
    <RoadmapDialog
      open={roadmapEdit.dialog.open}
      roadmap={roadmapEdit.dialog.roadmap}
      onDone={roadmapEdit.dialog.onDone}
      onClose={roadmapEdit.dialog.onClose}
      opener={roadmapEdit.dialog.opener}
    />
    {#if leadsPanel.shown && scope.current !== null}
      <AssignedLeadsPanel
        tenantSlug={scope.current}
        {roadmap}
        {shown}
        productLeadChanged={Boolean(changes.current?.roadmap.productLead)}
        pendingCount={countChanges(changes.current)}
        {leads}
        onClose={leadsPanel.close}
        onEditDetails={() => {
          // The roadmap dialog takes focus, and returns it where the panel would.
          roadmapEdit.open(leadsPanel.handOff())
        }}
        onLeft={(discarded: boolean) => {
          // The notice saying so takes focus as it shows.
          leadsPanel.handOff()
          left = { discarded }
        }}
        finalFocus={leadsPanel.finalFocus}
      />
    {/if}
    <!-- A write, so only for a member who may change the roadmap (STY-139). -->
    {#if roadmap.canEdit}
      <MatchListsAction {roadmap} />
    {/if}
    {#if addedNotice.shown}
      <AddedRoadmapNotice title={shown.title} onDismiss={addedNotice.dismiss} />
    {/if}
  </div>

  <!--
    The roadmap's items, or what stands in for them while they are read or can't be. The
    items show by the organisation list, so a read of either that can't be made is the
    items' failure (ADR-014). An expired session is the list's alert to show, once, above
    the title, with Reconnect; the items read earlier stay.
  -->
  {#if itemsData && organisationsData}
    <div class="flex flex-col gap-6">
      {#if itemsProblem.current && !itemsExpired && !itemsGone}
        <RoadmapsErrorState
          variant="alert"
          subject="items"
          error={itemsProblem.current}
          onRetry={retryItems}
          retrying={itemsAndOrgsFetching}
        />
      {/if}
      <!--
        While the items show under their headings, as More's View group once stuck;
        narrower, the header holds the switch's one button.
      -->
      <RoadmapItems
        roadmapId={roadmap.id}
        items={itemsData}
        organisations={organisationsData}
        pageItems={pageItems.current}
        {groups}
        view={itemsView.current}
        canEdit={roadmap.canEdit}
        {itemDialog}
        {movedMark}
        action={publishAction(roadmap)}
        onItemRemoved={focusAddItem}
        viewSwitch={tablet.current && placementsShown
          ? headingViewSwitch
          : undefined}
      />
    </div>
  {:else if itemsGone}
    {#if listFetching}
      {@render itemsSkeleton(itemsView.current)}
    {/if}
  {:else if !itemsExpired}
    {#if itemsProblem.current}
      <RoadmapsErrorState
        variant="panel"
        subject="items"
        error={itemsProblem.current}
        onRetry={retryItems}
        retrying={itemsAndOrgsFetching}
      />
    {:else}
      {@render itemsSkeleton(itemsView.current)}
    {/if}
  {/if}
</div>
