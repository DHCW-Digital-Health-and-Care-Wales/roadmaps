<script lang="ts">
  import { undoRemoval } from "@/domain/roadmap/item-removal"
  import { localise } from "@/domain/roadmap/localised-text"
  import type { Organisation } from "@/domain/roadmap/organisation"
  import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
  import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
  import { useLanguage, useTranslation } from "@/i18n"

  import CompactItemRow from "../components/compact-item-row.svelte"
  import RoadmapItemCard from "../components/roadmap-item-card.svelte"
  import type { ItemsView } from "../hooks/use-items-view.svelte.ts"
  import DropButton from "./drop-button.svelte"
  import EditButton from "./edit-button.svelte"
  import EditControls from "./edit-controls.svelte"
  import type { ElementBox, ItemControl } from "./editable-item-types"
  import { travel } from "./item-travel"
  import MoveMenu from "./move-menu.svelte"
  import MovedLabel from "./moved-label.svelte"
  import type { MarkMoved, MovedMark } from "./moved-mark.svelte.ts"
  import {
    dropPageItem,
    editPageItem,
    type PageItem,
  } from "./page-items.svelte.ts"
  import {
    usePendingChanges,
    usePendingChangesStore,
  } from "./pending-changes-context.svelte.ts"
  import { discardable } from "./pending-changes-store"
  import { type OrderMove, positionAfter, reorderItem } from "./pending-orders"
  import PendingMarks from "./pending-marks.svelte"
  import PendingTag from "./pending-tag.svelte"
  import RemoveButton from "./remove-button.svelte"
  import { revealMoved } from "./reveal-moved"

  interface EditableItemProps {
    roadmapId: string
    /** The roadmap's items as last read, to find the item's pending changes by. */
    items: readonly RoadmapItem[]
    /** The item, as the page has it (`usePageItems`). */
    pageItem: PageItem
    /** The organisation list the item's organisations are named from (ADR-014). */
    organisations: readonly Organisation[]
    /** Whether it is drawn as a card or as a row of the compact view (STY-067). */
    view: ItemsView
    /**
     * Whether the member may change the roadmap: without it the item has no controls,
     * and is only read (STY-139 S2).
     */
    canEdit: boolean
    /** Its 0-based place among the page's items. */
    position: number
    /**
     * Its place among its placement's items as the page shows them, and how many they
     * are; none for an unplaced item, which is in no order (STY-050 S1).
     */
    order?: { at: number; count: number } | undefined
    /** Says a status message: where the item now is in its placement's order (S2). */
    onAnnounce: (message: string) => void
    /** The moved mark, when the item carries it (STY-071). */
    mark?: MovedMark | undefined
    /**
     * The view transition name its card or row travels by after a move from its Move
     * menu (`travelNames`, STY-072); none for an item that shows at once where it lands.
     */
    travelName?: string | undefined
    /**
     * The Move menu moved the item: it takes the moved mark, and a move to another
     * placement is said where it lands (STY-071 S5).
     */
    onMovedByMenu: MarkMoved
    /** Which control takes focus as the item renders, once; see `onFocusRequest`. */
    focusRequest?: ItemControl | undefined
    /**
     * Asks for focus on a control of the item once the page has re-rendered: a change may
     * move it to another placement's list, as a new card or row.
     */
    onFocusRequest: (position: number, control: ItemControl) => void
    /** Called once a `focusRequest` has been met. */
    onFocused: () => void
    /** Edit was chosen: the page opens the item dialog on the item at `position`. */
    onEdit: (position: number) => void
    /** Remove was chosen: the page asks first, about the item at `position` (STY-049). */
    onRemove: (position: number) => void
    /**
     * Given to the item the dialog edits, or has just added, to hold its Edit: focus goes
     * there as the dialog closes, whichever list the item is then in.
     */
    dialogOpener?: ElementBox<HTMLButtonElement> | undefined
  }

  /** The reveal of an item's mark under way (`revealMoved`), and how to stop it. */
  interface Revealing {
    mark: MovedMark
    stop: () => void
  }

  /**
   * An item, as a card or as a row of the compact view (`view`, STY-067 S8, S9), with its
   * pending English, placement, tags, organisations and details shown and tagged, an
   * Edit that opens the item dialog on it (STY-044), a Move menu (STY-031 S1, S2), Remove,
   * which the page asks about first (STY-049 S1), and, while it has pending changes,
   * "Undo changes": in an opened row, for a row, as Remove is.
   */
  const {
    roadmapId,
    items,
    pageItem,
    organisations,
    view,
    canEdit,
    position,
    order,
    onAnnounce,
    mark,
    travelName,
    onMovedByMenu,
    focusRequest,
    onFocusRequest,
    onFocused,
    onEdit,
    onRemove,
    dialogOpener,
  }: EditableItemProps = $props()

  const translation = useTranslation()
  const language = useLanguage()
  const store = usePendingChangesStore()
  const snapshot = usePendingChanges()

  const shown = $derived(pageItem.shown)
  const entry = $derived(pageItem.entry)
  const removal = $derived(pageItem.removal)
  const isNew = $derived(pageItem.newItemId !== undefined)
  // Nothing is behind a new item, or a removal: once it is sent, a change to it would be
  // lost as the read after the publish settles it, so it waits, as "Discard all" does.
  // So does Remove: a removal made meanwhile would keep the item as read before the
  // publish, and take what it wrote for a co-lead's change.
  const publishing = $derived(!discardable(snapshot.current, roadmapId))
  const changeable = $derived(!isNew || !publishing)
  const editable = $derived(changeable && !removal)
  // A removal sent can't be called back, so "Undo removal" waits too.
  const droppable = $derived(removal ? !publishing : changeable)
  const title = $derived(localise(shown.title, language.current))
  const pending = $derived(
    isNew
      ? ("new" as const)
      : removal
        ? ("removed" as const)
        : entry
          ? ("changed" as const)
          : undefined,
  )

  let editButtonEl = $state<HTMLButtonElement | null>(null)
  let moveButtonEl = $state<HTMLButtonElement | null>(null)
  let removeButtonEl = $state<HTMLButtonElement | null>(null)
  let undoRemovalButtonEl = $state<HTMLButtonElement | null>(null)

  function bindEditButton(el: HTMLButtonElement | null) {
    editButtonEl = el
    // Sync synchronously during the DOM bind pass so an `ItemDialog` closing in the
    // same tick (after a cross-placement move or quick-add) reads the new button before
    // `FocusScope` runs `onCloseAutoFocus`.
    if (dialogOpener) dialogOpener.current = el
  }

  $effect.pre(() => {
    const target = dialogOpener
    const el = editButtonEl
    if (!target) return
    target.current = el
    return () => {
      if (target.current === el) target.current = null
    }
  })

  // Post-DOM effect so focus lands before the shell would rescue it to `<main>`.
  $effect(() => {
    const request = focusRequest
    if (request === undefined) return
    const control = {
      edit: editButtonEl,
      move: moveButtonEl,
      remove: removeButtonEl,
      "undo-removal": undoRemovalButtonEl,
    }[request]
    // Compact rows opened via `reveal` mount their drop/remove controls on the next pass.
    if (!control) return
    // Focus on Move follows a move, whose mark scrolls the page to the item, gliding.
    control.focus({ preventScroll: request === "move" })
    onFocused()
  })

  // The page scrolls to each mark once, as focus first comes to the item, and stops
  // following the bars once the item no longer carries it.
  let revealing: Revealing | null = null
  function startReveal(targetMark: MovedMark, item: Element): void {
    if (revealing?.mark === targetMark) return
    revealing?.stop()
    revealing = { mark: targetMark, stop: revealMoved(item) }
  }

  // A move that travels is drawn a moment after it is chosen, and the menu may have
  // handed focus back to Move by then: focus comes to the item before its mark does, so
  // the mark starts the reveal (STY-072).
  $effect(() => {
    const currentMark = mark
    const item = moveButtonEl?.closest("li")
    if (currentMark && item?.contains(document.activeElement)) {
      startReveal(currentMark, item)
    }
    return () => {
      // Its own reveal only: the next mark's may have started before this runs.
      if (currentMark && revealing?.mark === currentMark) {
        revealing.stop()
        revealing = null
      }
    }
  })

  function reveal(event: FocusEvent & { currentTarget: HTMLLIElement }) {
    if (mark) startReveal(mark, event.currentTarget)
  }

  // A move from the Move menu travels to where it lands (STY-072); one from a dialog
  // does not (D3).
  function move(placement: RoadmapPlacement) {
    if (!editable) return
    const from = shown.placement
    const movedItem = pageItem
    travel("across", () => {
      store.current.update(roadmapId, (changes) =>
        editPageItem(changes, items, movedItem, position, { placement }),
      )
      onMovedByMenu(movedItem, { kind: "placement", from }, placement)
      onFocusRequest(position, "move")
    })
  }

  function reorder(to: OrderMove) {
    if (!order || publishing || removal) return
    const currentPlacement = shown.placement
    const currentOrder = order
    const movedItem = pageItem
    travel("within", () => {
      store.current.update(roadmapId, (changes) =>
        reorderItem(changes, items, position, to),
      )
      const at = positionAfter(currentOrder.at, currentOrder.count, to)
      if (currentPlacement !== null) {
        onMovedByMenu(movedItem, { kind: to }, currentPlacement)
      }
      onAnnounce(
        translation.t(`roadmaps.edit.order.moved.${to}`, {
          position: at + 1,
          count: currentOrder.count,
        }),
      )
      // It is drawn again in its new place: focus goes back to its Move.
      onFocusRequest(position, "move")
    })
  }

  function drop() {
    if (!droppable) return
    if (removal) {
      store.current.update(roadmapId, (changes) =>
        undoRemoval(changes, removal),
      )
      onFocusRequest(position, "remove")
      return
    }
    store.current.update(roadmapId, (changes) =>
      dropPageItem(changes, items, pageItem, position),
    )
    // "Undo changes" goes with the changes, and the item may go to another list.
    onFocusRequest(position, "edit")
  }

  function remove() {
    if (!publishing) onRemove(position)
  }

  function edit() {
    if (editable) onEdit(position)
  }
</script>

{#snippet movedBadge(shortens: boolean)}
  {#if mark}
    <MovedLabel move={mark.move} {shortens} />
  {/if}
{/snippet}

{#snippet rowMark()}
  {@render movedBadge(true)}
{/snippet}

{#snippet cardMark()}
  {@render movedBadge(false)}
{/snippet}

{#snippet rowTag()}
  <PendingTag {pending} subject={title} />
{/snippet}

{#snippet moveMenuControl(iconOnly: boolean)}
  <MoveMenu
    bind:ref={moveButtonEl}
    subject={title}
    placement={shown.placement}
    position={order && order.count > 1
      ? { ...order, held: publishing }
      : undefined}
    disabled={!editable}
    {iconOnly}
    onMove={move}
    onReorder={reorder}
  />
{/snippet}

{#snippet cardMoveMenu()}
  {@render moveMenuControl(false)}
{/snippet}

{#snippet removeControl()}
  {#if !removal}
    <RemoveButton
      bind:ref={removeButtonEl}
      subject={title}
      disabled={publishing}
      size="sm"
      onRemove={remove}
    />
  {/if}
{/snippet}

{#snippet rowActions(wide: boolean)}
  {@render moveMenuControl(!wide)}
  <EditButton
    bind:ref={() => editButtonEl, bindEditButton}
    subject={title}
    disabled={!editable}
    size="sm"
    iconOnly={!wide}
    onEdit={edit}
  />
{/snippet}

{#snippet rowDrop()}
  <div class="flex flex-wrap gap-2">
    <DropButton
      bind:ref={
        () => (removal ? undoRemovalButtonEl : null),
        (el: HTMLButtonElement | null) => {
          if (removal) undoRemovalButtonEl = el
        }
      }
      subject={title}
      {pending}
      disabled={!droppable}
      size="sm"
      onDrop={drop}
    />
    {@render removeControl()}
  </div>
{/snippet}

{#snippet cardEditableActions()}
  <EditControls
    subject={title}
    {pending}
    {editable}
    {droppable}
    bind:editButton={() => editButtonEl, bindEditButton}
    bind:dropButton={
      () => (removal ? undoRemovalButtonEl : null),
      (el: HTMLButtonElement | null) => {
        if (removal) undoRemovalButtonEl = el
      }
    }
    remove={!removal ? removeControl : undefined}
    mark={mark ? cardMark : undefined}
    move={cardMoveMenu}
    onEdit={edit}
    onDrop={drop}
  />
{/snippet}

{#snippet cardReadOnlyMarks()}
  <PendingMarks {pending} mark={mark ? cardMark : undefined} subject={title} />
{/snippet}

{#if view === "compact"}
  <CompactItemRow
    item={shown}
    {organisations}
    struck={removal !== undefined}
    reveal={focusRequest === "remove" || focusRequest === "undo-removal"}
    tag={pending ? rowTag : undefined}
    mark={mark ? rowMark : undefined}
    {travelName}
    onfocusin={reveal}
    actions={canEdit ? rowActions : undefined}
    drop={canEdit ? rowDrop : undefined}
  />
{:else}
  <RoadmapItemCard
    item={shown}
    {organisations}
    struck={removal !== undefined}
    marked={mark !== undefined}
    {travelName}
    onfocusin={reveal}
    actions={canEdit
      ? cardEditableActions
      : mark || pending
        ? cardReadOnlyMarks
        : undefined}
  />
{/if}
