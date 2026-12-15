<script lang="ts">
  import { type Snippet, untrack } from "svelte"
  import { MediaQuery } from "svelte/reactivity"

  import { LEFT_OUT } from "@/components/layout/left-out"
  import NavigationMenuButton from "@/components/layout/navigation-menu-button.svelte"
  import StickyHeader from "@/components/layout/sticky-header.svelte"
  import type { LocalisedText } from "@/domain/roadmap/localised-text"
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import { TABLET_WIDTH, WIDER_THAN_A_PHONE } from "@/lib/media-queries"
  import { cn } from "@/lib/utils"

  import ChangedTag from "../editing/changed-tag.svelte"
  import PublishRoadmapButton from "../editing/publish-roadmap-button.svelte"
  import type { PublishedState } from "../editing/use-published-state.svelte.ts"
  import type { ItemsView } from "../hooks/use-items-view.svelte.ts"
  import JumpToMenu from "../placement-navigation/jump-to-menu.svelte"
  import PlacementLinks from "../placement-navigation/placement-links.svelte"
  import type { PlacementNavigation } from "../placement-navigation/use-placement-navigation.svelte.ts"
  import AddItemButton from "./add-item-button.svelte"
  import ContentText from "./content-text.svelte"
  import FocusHandOff from "./focus-hand-off.svelte"
  import ItemsViewSwitch from "./items-view-switch.svelte"
  import ListMismatchBadges from "./list-mismatch-badges.svelte"
  import NotPublishedNotice from "./not-published-notice.svelte"
  import RefreshButton from "./refresh-button.svelte"
  import type { AssignedLeadsEntry } from "./roadmap-more-menu-types"
  import RoadmapMoreMenu from "./roadmap-more-menu.svelte"

  interface RoadmapHeaderProps {
    /** The roadmap as read, with what the member may do with it (STY-139). */
    roadmap: Roadmap
    /** The title as shown, pending edits applied. */
    title: LocalisedText
    /** The title has a pending edit. */
    titleChanged: boolean
    /** The heading, where focus can be sent. */
    heading?: HTMLHeadingElement | null | undefined
    publishedState: PublishedState
    /** The line under the title: the roadmap's facts and its product details. */
    details: Snippet
    /** Under the facts, who may edit the roadmap, or why the member may not (STY-180). */
    access: Snippet
    /**
     * More's "Assigned leads", for a member who may manage the roadmap's leads (STY-168
     * D9); none for anyone else. It brings More, even to a member who may neither change
     * nor publish the roadmap.
     */
    assignedLeads?: AssignedLeadsEntry | undefined
    /** A read of the page's roadmap data is in flight. */
    fetching: boolean
    onRefresh: () => void
    /** More's "Edit product details" was chosen, with More, where focus returns. */
    onEditRoadmap: (from: HTMLElement | null) => void
    addItemButton?: HTMLButtonElement | null | undefined
    /** The roadmap's items are read, so one can be added. */
    canAddItem: boolean
    onAddItem: () => void
    /**
     * The placement navigation, while the page has placements to jump to (STY-053): while
     * the items show under their headings, so the view can be switched too.
     */
    navigation?: PlacementNavigation | undefined
    /**
     * The view the items show in, and the choice of the other: narrower than a tablet the
     * switch's one button (STY-067 S2); from a tablet's width, once stuck and while there
     * is `navigation`, More's View group, as the page's switch beside the first section's
     * heading has scrolled away.
     */
    itemsView: ItemsView
    onChooseView: (view: ItemsView) => void
  }

  /**
   * Where each part of the block sits, by layout: `stuck`, slimmed at the top of the
   * screen; `tablet`, in the page from 768px; `narrow`, in the page below that, where the
   * controls' wrapper gives way so each control takes a cell of the block's grid, More
   * beside the title and the rest under the details.
   */
  const LAYOUT_CLASSES = {
    stuck: {
      // From a tablet: the title, the controls on its right, then the links across.
      block:
        "grid-cols-1 gap-x-4 gap-y-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center",
      title: "",
      // Out of sight but still reachable (`LEFT_OUT`).
      details: "sr-only",
      controls: "flex min-w-0 items-start gap-3",
      addItem: "",
      more: "",
      jumpTo: "flex-1",
      jumpToAlone: "flex-1",
      links: "border-b-0 md:col-span-2",
    },
    tablet: {
      block: "grid-cols-[minmax(0,1fr)_auto] gap-x-4",
      title: "row-start-1 flex-wrap",
      // Clear of the buttons' shadow and of "Product details"' 44px press target.
      details: "col-span-2 row-start-2 mt-3 flex flex-col gap-3",
      controls: "flex min-w-0 items-start gap-3",
      addItem: "",
      more: "",
      jumpTo: "flex-1",
      jumpToAlone: "flex-1",
      links: "col-span-2 mt-3",
    },
    narrow: {
      block: "grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3",
      title: "col-span-2 row-start-1 flex-wrap",
      details: "col-span-3 row-start-2 mt-1 flex flex-col gap-3",
      controls: "contents",
      addItem: "row-start-3 mt-4",
      more: "col-start-3 row-start-1",
      jumpTo: "col-span-2 col-start-2 row-start-3 mt-4",
      // With no "Add an item" before it, from the row's start (STY-139 S2).
      jumpToAlone: "col-span-3 row-start-3 mt-4",
      links: "",
    },
  } as const

  const TABLET_PARTS = ["controls", "details"] as const
  const NARROW_PARTS = ["details", "controls"] as const

  /**
   * The top of a roadmap's page (STY-065 S1): its title, with a badge when it is out of
   * step with the family or category list (STY-027 S4, S8) and a Changed tag; its
   * actions, "Add an item" (STY-046 S1) and More (STY-052 D6); `details`, one line; for
   * a roadmap not published, the Not published notice with "Publish roadmap" (S4); then
   * the jump control.
   *
   * From a tablet's width the actions sit at the end of the title's row, where they stay
   * once stuck, and the jump control is the row of placement links, the same at the top
   * and once stuck (S6). The switch between the items' views (STY-067 S1) is not here but
   * beside the first section's heading, and once stuck More holds the choice of view,
   * while the items show under their headings.
   * Narrower, More is "…" at the end of the title's row, and "Add an item", "Jump to"
   * and the switch's one button, "Compact view", share the row under the details, "Jump
   * to" growing to fill it (S7, STY-067 S2).
   *
   * It sticks at the top of the screen once the page has scrolled past it (STY-052 S1,
   * D5), slimmed to the title and the controls (STY-060 S3, S4): narrower than a tablet
   * two rows, the menu button and the title, then the controls, "Jump to" growing to fill
   * the row before "Compact view", and on a phone the title cut after two lines and Add an
   * item and More icons (D2); from a tablet the title with Add an item and More on its
   * right, then the links.
   * Its full title stays its name. Stuck, the details and the notice are visually
   * hidden, never unmounted, so the product details keep their state, and More holds
   * "Publish roadmap" at every width (STY-059 D7). A control among them reached from
   * after it, by Shift+Tab or a screen reader, scrolls the page back, so the block lets
   * go and shows it; tabbed into from before, focus goes on past it (`LEFT_OUT`). Every
   * control keeps its parent as the row sticks and lets go, so focus on it stays
   * (`StickyHeader`), but a read-only member's Refresh and More, which take each other's
   * place and hand focus on (`handOffFocus`). The strip starts with the shell's menu
   * button, so the navigation is one press away (STY-054 D8).
   *
   * The controls come before the details in the page's order from a tablet's width, as
   * they are drawn, and after them narrower, where only More is drawn out of that order
   * (STY-065 D8).
   *
   * A member who may not change the roadmap (`roadmap.canEdit`) has no "Add an item" and
   * no "Edit product details", and `access`, under the facts, says who can change it;
   * one who may not publish it (`roadmap.canPublish`) has no "Publish roadmap" or
   * "Unpublish roadmap", and the Not published notice has no action. With neither, More
   * would hold Refresh alone, so Refresh stands in its place (STY-139 S2, S3, D3), except
   * from a tablet's width once stuck, while the items show under their headings, where
   * More holds the choice of view too, and for a member who may manage the roadmap's leads,
   * where it holds "Assigned leads".
   */
  let {
    roadmap,
    title,
    titleChanged,
    heading = $bindable<HTMLHeadingElement | null>(null),
    publishedState,
    details,
    access,
    assignedLeads,
    fetching,
    onRefresh,
    onEditRoadmap,
    addItemButton = $bindable<HTMLButtonElement | null>(null),
    canAddItem,
    onAddItem,
    navigation,
    itemsView,
    onChooseView,
  }: RoadmapHeaderProps = $props()

  const widerThanPhone = new MediaQuery(WIDER_THAN_A_PHONE)
  const phone = $derived(!widerThanPhone.current)
  const tablet = new MediaQuery(TABLET_WIDTH)
  const notPublished = $derived(!roadmap.published)
  const canEdit = $derived(roadmap.canEdit)
  const canPublish = $derived(roadmap.canPublish)
  const readOnly = $derived(!canEdit && !canPublish)

  let headerGridEl: HTMLDivElement | null = null
  let focusBeforeReorder: HTMLElement | null = null
  let lastTablet = untrack(() => tablet.current)

  // Moving keyed `{#each}` branches calls `insertBefore`, which drops focus in Chromium.
  // Capture the focused header control before DOM reorder and restore it right after (D8).
  $effect.pre(() => {
    const currentTablet = tablet.current
    if (currentTablet === lastTablet) return
    lastTablet = currentTablet
    const active = document.activeElement
    focusBeforeReorder =
      active instanceof HTMLElement && headerGridEl?.contains(active)
        ? active
        : null
  })

  $effect(() => {
    if (tablet.current !== lastTablet) return
    const target = focusBeforeReorder
    focusBeforeReorder = null
    if (target?.isConnected && document.activeElement !== target) {
      target.focus({ preventScroll: true })
    }
  })
</script>

{#snippet publishNoticeAction()}
  <PublishRoadmapButton state={publishedState} />
{/snippet}

<StickyHeader>
  {#snippet children(stuck: boolean)}
    {@const layoutClasses = stuck
      ? LAYOUT_CLASSES.stuck
      : tablet.current
        ? LAYOUT_CLASSES.tablet
        : LAYOUT_CLASSES.narrow}
    <!--
      From a tablet's width, once stuck, the choice of view is More's while the items show
      under their headings: the page's switch is beside the first.
    -->
    {@const viewChoice =
      stuck && tablet.current && navigation
        ? { current: itemsView, onChoose: onChooseView }
        : undefined}
    {@const offersMore =
      !readOnly || viewChoice !== undefined || assignedLeads !== undefined}
    <div bind:this={headerGridEl} class={cn("grid", layoutClasses.block)}>
      <div
        class={cn(
          "flex min-w-0 items-center gap-x-3 gap-y-2",
          layoutClasses.title,
        )}
      >
        {#if stuck}
          <NavigationMenuButton variant="secondary" />
        {/if}
        <h1
          bind:this={heading}
          tabindex="-1"
          class={cn(
            "outline-none focus-visible:focus-ring",
            stuck
              ? // Two lines on a phone, one from 640px, cut with an ellipsis.
                "line-clamp-2 min-w-0 text-heading-xs wrap-break-word sm:line-clamp-1 sm:text-heading-s"
              : "text-heading-l text-pretty wrap-break-word sm:text-heading-xl",
          )}
        >
          <ContentText value={title} />
        </h1>
        {#if !stuck}
          <ListMismatchBadges {roadmap} />
          {#if titleChanged}
            <ChangedTag />
          {/if}
        {/if}
      </div>
      <!--
        In the order they are drawn, as far as one order can be (D8). Keyed by part so
        sticking and releasing never remounts controls or resets ProductDetails.
      -->
      {#each tablet.current ? TABLET_PARTS : NARROW_PARTS as part (part)}
        {#if part === "controls"}
          <div class={layoutClasses.controls}>
            {#if canEdit}
              <AddItemButton
                bind:ref={addItemButton}
                compact={stuck && phone}
                disabled={!canAddItem}
                onAdd={onAddItem}
                class={layoutClasses.addItem}
              />
            {/if}
            {#if readOnly}
              <!--
                A read-only member's Refresh and More swap as the header sticks with a view
                to choose, or as "Assigned leads" comes or goes: focus on the one going
                goes to the one coming.
              -->
              <FocusHandOff key={offersMore}>
                {#if offersMore}
                  <RoadmapMoreMenu
                    {fetching}
                    {onRefresh}
                    onEdit={canEdit ? onEditRoadmap : undefined}
                    compact={stuck ? phone : !tablet.current}
                    class={layoutClasses.more}
                    publishedState={!canPublish || (notPublished && !stuck)
                      ? null
                      : publishedState}
                    {viewChoice}
                    {assignedLeads}
                  />
                {:else}
                  <RefreshButton
                    {fetching}
                    {onRefresh}
                    class={layoutClasses.more}
                  />
                {/if}
              </FocusHandOff>
            {:else if offersMore}
              <!-- In the Not published notice at the top, in More once stuck (D7). -->
              <RoadmapMoreMenu
                {fetching}
                {onRefresh}
                onEdit={canEdit ? onEditRoadmap : undefined}
                compact={stuck ? phone : !tablet.current}
                class={layoutClasses.more}
                publishedState={!canPublish || (notPublished && !stuck)
                  ? null
                  : publishedState}
                {viewChoice}
                {assignedLeads}
              />
            {:else}
              <RefreshButton
                {fetching}
                {onRefresh}
                class={layoutClasses.more}
              />
            {/if}
            {#if !tablet.current}
              <!-- "Jump to" fills the room up to "Compact view", at the row's end. -->
              <div
                class={cn(
                  "flex min-w-0 justify-end gap-3",
                  canEdit ? layoutClasses.jumpTo : layoutClasses.jumpToAlone,
                )}
              >
                {#if navigation}
                  <JumpToMenu {navigation} />
                {/if}
                <ItemsViewSwitch
                  view={itemsView}
                  onChoose={onChooseView}
                  single
                />
              </div>
            {/if}
          </div>
        {:else}
          <!--
            Stuck, a control here reached from after it makes the block let go and show it;
            from before, Tab passes it by.
          -->
          <div class={layoutClasses.details} {...stuck ? LEFT_OUT : {}}>
            {@render details()}
            {@render access()}
            {#if notPublished}
              <NotPublishedNotice
                action={canPublish ? publishNoticeAction : undefined}
              />
            {/if}
          </div>
        {/if}
      {/each}
      {#if navigation && tablet.current}
        <PlacementLinks {navigation} class={layoutClasses.links} />
      {/if}
    </div>
  {/snippet}
</StickyHeader>
