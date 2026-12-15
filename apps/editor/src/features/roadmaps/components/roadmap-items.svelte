<script lang="ts">
  import { TriangleAlert } from "@lucide/svelte"
  import type { Snippet } from "svelte"
  import { SvelteMap } from "svelte/reactivity"

  import type { Organisation } from "@/domain/roadmap/organisation"
  import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
  import { useTranslation } from "@/i18n"

  import ItemDialog from "../dialogs/item-dialog.svelte"
  import EditableItem from "../editing/editable-item.svelte"
  import type { ItemControl } from "../editing/editable-item-types"
  import { travelNames } from "../editing/item-travel"
  import type {
    MarkMoved,
    PageMovedMark,
  } from "../editing/moved-mark.svelte.ts"
  import {
    groupPageItemsWith,
    type PageItem,
    placeInOrder,
  } from "../editing/page-items.svelte.ts"
  import { usePendingChangesStore } from "../editing/pending-changes-context.svelte.ts"
  import type { PublishAction } from "../editing/pending-changes-store"
  import PlacementHeading from "../editing/placement-heading.svelte"
  import QuickAdd from "../editing/quick-add.svelte"
  import RemovalDialog from "../editing/removal-dialog.svelte"
  import type { PageItemDialog } from "../editing/use-item-dialog.svelte.ts"
  import { useRemovalDialog } from "../editing/use-removal-dialog.svelte.ts"
  import {
    hasGroupedItems,
    type Positioned,
    type RoadmapItemGroups,
  } from "../group-roadmap-items"
  import type { ItemsView } from "../hooks/use-items-view.svelte.ts"
  import { jumpTargetHeadingId } from "../placement-navigation/jump-targets"
  import AddItemButton from "./add-item-button.svelte"
  import CardGrid from "./card-grid.svelte"
  import CompactList from "./compact-list.svelte"
  import SectionHeadingRow from "./section-heading-row.svelte"
  import StatusPanel from "./status-panel.svelte"

  interface RoadmapItemsProps {
    roadmapId: string
    /** The roadmap's items as last read. */
    items: readonly RoadmapItem[]
    organisations: readonly Organisation[]
    /** The page's items, by position (`usePageItems`). */
    pageItems: readonly PageItem[]
    /**
     * Those items as the page shows them, then the items new to it, by placement
     * (`groupPageItems`).
     */
    groups: RoadmapItemGroups<PageItem>
    /** Whether the items show as cards or as rows (STY-067). */
    view: ItemsView
    /**
     * Whether the member may change the roadmap (`Roadmap.canEdit`): without it nothing
     * here adds, moves, edits or removes an item (STY-139 S2).
     */
    canEdit: boolean
    /** The page's one item dialog (`useItemDialog`). */
    itemDialog: PageItemDialog
    /** The page's moved mark (`useMovedMark`, STY-071). */
    movedMark: PageMovedMark
    /** Whether the roadmap's changes are published or saved, as Remove's question says. */
    action: PublishAction
    /** A new item was removed, its card or row with it: focus needs somewhere to go (S6). */
    onItemRemoved: () => void
    /**
     * The switch between the views, at the end of the first section's heading row, from a
     * tablet's width; none on a roadmap with no items, where there is nothing to switch.
     */
    viewSwitch?: Snippet | undefined
  }

  /** The control of the item at `position` that focus goes to as it next renders. */
  interface FocusRequest {
    position: number
    control: ItemControl
  }

  /**
   * An item's place among its placement's items, `at` of `count`: none for an unplaced
   * item, which is in no order, or a removed one, which has no place in it.
   */
  function orderOf(
    ordered: boolean,
    at: number | undefined,
    count: number,
  ): { at: number; count: number } | undefined {
    return ordered && at !== undefined ? { at, count } : undefined
  }

  const unplacedId = jumpTargetHeadingId("unplaced")

  /**
   * A roadmap's items: those the public site leaves out first, flagged (D4), then all six
   * placements in the public site's order, each under its heading and ending with its
   * quick add, which adds an item there by its title (STY-080 S1); each heading is where
   * the placement navigation jumps (STY-053). A roadmap with no items, and none pending,
   * has one dashed panel instead, saying what to add, with "Add an item" (D5, STY-042
   * S2, STY-046 S8). Each item can be moved, and shows its pending changes, in its
   * pending placement (STY-025, STY-031), last there, in the order moved (STY-051 S1);
   * an item added and not yet published shows after those (STY-046 S3). A placement
   * whose order is pending shows its items in it, under a heading that says so
   * (`PlacementHeading`, STY-050 S3); what a move within a placement and "Undo order"
   * came to is said in a status line. Edit on an item, and
   * "Add an item", open the page's one item dialog, which is drawn here. The items show
   * as cards, or as the compact view's rows, under the same headings in the same groups
   * and order (`view`, STY-067 S3). An item's Remove asks first, in the page's one
   * removal dialog, drawn here too (STY-049 S1). A removed item shows where it did, but
   * is no stop of its placement's order: the others' positions count without it (S8).
   * The item moved last carries the moved mark (STY-071); a move to another placement
   * from the Move menu is said in the status line too, with where it shows there (S5).
   * A move from the Move menu travels there first, across lists too, and "Undo order"
   * has the items travel back, each item paired with itself by its view transition name
   * (STY-072, STY-073).
   *
   * To a member who may not change the roadmap (`canEdit`) the items are only read: no
   * quick add, no item controls and no dialogs; a placement with no items says so under
   * its heading, which stays for the placement navigation, and a roadmap with none says
   * what will show, with no "Add an item" (STY-139 S2, D3).
   */
  const {
    roadmapId,
    items,
    organisations,
    pageItems,
    groups,
    view,
    canEdit,
    itemDialog,
    movedMark,
    action,
    onItemRemoved,
    viewSwitch,
  }: RoadmapItemsProps = $props()

  const translation = useTranslation()
  const store = usePendingChangesStore()

  let said = $state.raw<{ serial: number; text: string } | undefined>(undefined)
  // A moved item is drawn anew, in another list, so focus is handed to it here.
  let focus = $state.raw<FocusRequest | null>(null)
  let panelAddButtonEl = $state.raw<HTMLButtonElement | null>(null)

  function requestFocus(position: number, control: ItemControl) {
    focus = { position, control }
  }
  function focused() {
    focus = null
  }
  function announce(text: string) {
    said = { serial: (said?.serial ?? 0) + 1, text }
  }

  const removalDialog = useRemovalDialog(() => ({
    roadmapId,
    action,
    items,
    pageItems,
    onFocusRequest: requestFocus,
    onNewItemRemoved: onItemRemoved,
    onMoved: movedMark.moved,
  }))

  // A move from the Move menu marks the item and, to another placement, is said with
  // where it now shows there (S5), from the store the move has just changed. A move
  // within one is said by the item (`EditableItem`); one from a dialog says nothing new
  // (D11, D16).
  const movedByMenu: MarkMoved = (item, move, to) => {
    movedMark.moved(item, move, to)
    if (move.kind !== "placement") return
    const place = placeInOrder(
      groupPageItemsWith(
        items,
        store.current.getSnapshot().changes.get(roadmapId),
        pageItems,
      ),
      item.key,
    )
    if (!place) return
    announce(
      translation.t(
        move.from === null ? "roadmaps.edit.placedIn" : "roadmaps.edit.movedTo",
        {
          placement: translation.t(`roadmaps.items.placements.${to}`),
          position: place.at + 1,
          count: place.count,
        },
      ),
    )
  }

  const names = $derived(travelNames(pageItems))
  const unplaced = $derived(groups.unplaced)
  const placements = $derived(groups.placements)
</script>

{#snippet emptyAction()}
  <AddItemButton
    bind:ref={panelAddButtonEl}
    onAdd={() => {
      itemDialog.add(() => panelAddButtonEl)
    }}
  />
{/snippet}

{#snippet itemList(
  placed: readonly Positioned<PageItem>[],
  labelledBy: string,
  ordered: boolean,
  end?: Snippet,
)}
  {@const List = view === "compact" ? CompactList : CardGrid}
  <!-- A removed item has no place in its placement's order (STY-049 S8). -->
  {@const stops = placed.filter(({ item }) => item.removal === undefined)}
  {@const stopAt = new SvelteMap(
    stops.map(({ position }, at) => [position, at]),
  )}
  <List aria-labelledby={labelledBy}>
    {#each placed as { item: pageItem, position } (pageItem.key)}
      <EditableItem
        {roadmapId}
        {items}
        {pageItem}
        {organisations}
        {view}
        {canEdit}
        {position}
        order={orderOf(ordered, stopAt.get(position), stops.length)}
        onAnnounce={announce}
        mark={movedMark.mark?.key === pageItem.key ? movedMark.mark : undefined}
        travelName={names.get(pageItem.key)}
        onMovedByMenu={movedByMenu}
        focusRequest={focus?.position === position ? focus.control : undefined}
        onFocusRequest={requestFocus}
        onFocused={focused}
        onEdit={itemDialog.edit}
        onRemove={removalDialog.ask}
        dialogOpener={itemDialog.cardAt === position
          ? itemDialog.cardOpener
          : undefined}
      />
    {/each}
    {@render end?.()}
  </List>
{/snippet}

{#if !hasGroupedItems(groups)}
  <StatusPanel
    compact
    title={translation.t("roadmaps.items.empty.title")}
    description={translation.t(
      canEdit
        ? "roadmaps.items.empty.description"
        : "roadmaps.items.empty.readOnly",
    )}
    action={canEdit ? emptyAction : undefined}
  />
{:else}
  <div class="flex flex-col gap-10">
    <!-- There from the start, so what a move came to is announced. -->
    <p role="status" class="sr-only">
      <!-- A new node each time, so a message said twice is announced twice. -->
      {#key said?.serial}
        <span>{said?.text ?? ""}</span>
      {/key}
    </p>
    {#if unplaced.length > 0}
      <div
        class="flex flex-col gap-3 border-l-8 border-status-warning-border pl-4 sm:pl-6"
      >
        <SectionHeadingRow end={viewSwitch}>
          <!-- Where the placement navigation moves focus (STY-053 S4). -->
          <h2
            id={unplacedId}
            tabindex="-1"
            class="flex items-center gap-2 text-heading-m outline-none focus-visible:focus-ring [&>svg]:size-6 [&>svg]:shrink-0"
          >
            <TriangleAlert aria-hidden="true" />
            {translation.t("roadmaps.items.unplaced.title")}
          </h2>
        </SectionHeadingRow>
        <p class="text-pretty">
          {translation.t("roadmaps.items.unplaced.description")}
        </p>
        {@render itemList(unplaced, unplacedId, false)}
      </div>
    {/if}
    {#each placements as { placement, items: placed }, index (placement)}
      {@const id = jumpTargetHeadingId(placement)}
      <div class="flex flex-col gap-3">
        <!-- The first section's: this one's, unless the unplaced come first. -->
        <PlacementHeading
          {roadmapId}
          {placement}
          {id}
          {canEdit}
          onAnnounce={announce}
          onUndone={movedMark.orderUndone}
          end={index === 0 && unplaced.length === 0 ? viewSwitch : undefined}
        />
        {#if !canEdit && placed.length === 0}
          <p class="text-muted-foreground">
            {translation.t("roadmaps.items.noneInPlacement")}
          </p>
        {:else}
          {#snippet quickAddEnd()}
            <QuickAdd
              {roadmapId}
              {items}
              {placement}
              {view}
              first={placed.length === 0}
              onAnnounce={announce}
              onExpand={itemDialog.add}
            />
          {/snippet}
          {@render itemList(
            placed,
            id,
            true,
            canEdit ? quickAddEnd : undefined,
          )}
        {/if}
      </div>
    {/each}
  </div>
{/if}
<!-- After either, so it stays as the first item added takes the panel's place. -->
{#if itemDialog.drawn}
  {#key itemDialog.drawn.key}
    <ItemDialog {...itemDialog.drawn.props} />
  {/key}
{/if}
{#if removalDialog.drawn}
  {#key removalDialog.drawn.key}
    <RemovalDialog {...removalDialog.drawn.props} />
  {/key}
{/if}
