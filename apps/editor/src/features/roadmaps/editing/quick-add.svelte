<script lang="ts">
  import { Maximize2, Plus } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import { Input } from "@/components/ui/input"
  import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
  } from "@/components/ui/tooltip"
  import { ITEM_MAX_LENGTH } from "@/domain/roadmap/field-length"
  import { addNewItem, checkNewItem } from "@/domain/roadmap/new-item"
  import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
  import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
  import { useTranslation } from "@/i18n"
  import { type ElementGetter, firstMounted } from "@/lib/first-mounted"
  import { cn } from "@/lib/utils"

  import FieldError from "../components/field-error.svelte"
  import type { ItemsView } from "../hooks/use-items-view.svelte.ts"
  import { useRoadmapRepository } from "../roadmap-repository-context.svelte.ts"
  import { usePendingChangesStore } from "./pending-changes-context.svelte.ts"
  import type { ExpandedQuickAdd } from "./use-item-dialog.svelte.ts"
  import { useLeaveAfterPress } from "./use-leave-after-press.svelte.ts"

  interface QuickAddProps {
    roadmapId: string
    /** The roadmap's items as last read, which a new item's ID must differ from. */
    items: readonly RoadmapItem[]
    /** Where what it adds goes. */
    placement: RoadmapPlacement
    /** Whether it ends a list of cards or of the compact view's rows. */
    view: ItemsView
    /** Whether the placement shows no items, so what it adds is the first. */
    first: boolean
    /** Says a status message: what was added, and where. */
    onAnnounce: (message: string) => void
    /**
     * "Add more details" was chosen: opens the item dialog from `from`, the field while
     * it is open and else its "Add an item", to add the item `expanded` (STY-081).
     */
    onExpand: (from: ElementGetter, expanded: ExpandedQuickAdd) => void
  }

  /** A title as quick add keeps it: trimmed, its runs of spaces made one (S6). */
  function tidyTitle(title: string): string {
    return title.trim().replace(/\s+/g, " ")
  }

  /**
   * Quick add (STY-080): the last of a placement's cards or rows, "Add an item", or "Add
   * the first item" in a placement that has none, named for its placement (S1). Chosen,
   * a title field takes its place, focused, with Add and Cancel (S2). Enter, or Add,
   * keeps a new item with that title alone pending, last in the placement, says so, and
   * leaves the field open and empty for the next (S3); an empty title adds nothing (S6),
   * and one longer than a title may hold adds nothing and says so at the field, focused,
   * and aloud (STY-155 S2). Escape and Cancel drop what was typed and bring the control
   * back, focused (S4). Leaving the field, by a press elsewhere or Tab, drops it too,
   * once a press that left it has landed (`useLeaveAfterPress`), so the page shrinking
   * under the pointer cannot move what was pressed (S5).
   *
   * "Add more details", inside the end of the title, opens the item dialog with the
   * title, tidied, and the placement (STY-081 S1, S2).
   */
  const {
    roadmapId,
    items,
    placement,
    view,
    first,
    onAnnounce,
    onExpand,
  }: QuickAddProps = $props()

  const translation = useTranslation()
  const store = usePendingChangesStore()
  const repository = useRoadmapRepository()
  const errorId = $props.id()

  let open = $state(false)
  let title = $state("")
  // Said at the field from an Add that refused a title too long, until the next Add.
  let tooLong = $state(false)
  // Bumped by each item added, so the field is brought into view again below it.
  let added = $state(0)
  let entryEl = $state<HTMLLIElement | null>(null)
  let fieldEl = $state<HTMLInputElement | null>(null)
  let controlEl = $state<HTMLButtonElement | null>(null)
  // Whether the control takes focus back as the field closes: not when it was left.
  let returnFocus = false

  const placementName = $derived(
    translation.t(`roadmaps.items.placements.${placement}`),
  )
  const tooLongMessage = $derived(
    translation.t("roadmaps.edit.tooLong", { max: ITEM_MAX_LENGTH.title }),
  )

  $effect(() => {
    if (open) {
      fieldEl?.focus()
    } else if (returnFocus) {
      returnFocus = false
      controlEl?.focus()
    }
  })

  $effect(() => {
    // On a phone the keyboard covers the foot of the screen: the title, Add and Cancel
    // come into view above it (S7).
    if (open && added >= 0) entryEl?.scrollIntoView({ block: "nearest" })
  })

  function close(focusControl: boolean) {
    returnFocus = focusControl
    title = ""
    tooLong = false
    open = false
  }

  function add(event: SubmitEvent) {
    event.preventDefault()
    const tidied = tidyTitle(title)
    const problem = checkNewItem({ title: tidied, placement }).problems.title
    tooLong = problem === "too-long"
    // A blank title adds nothing, and the field stays (S6), as does one too long: said
    // at the field, focused for it from Add, and aloud, as focus may not move.
    if (problem === "too-long") {
      fieldEl?.focus()
      onAnnounce(tooLongMessage)
    }
    const repo = repository.current
    if (problem || !repo) return
    store.current.update(roadmapId, (changes) =>
      addNewItem(changes, { title: tidied, placement }, items, () =>
        repo.newItemId(),
      ),
    )
    title = ""
    added += 1
    // Back in the title for the next, as after Add chosen by keyboard.
    fieldEl?.focus()
    onAnnounce(
      translation.t("roadmaps.items.quickAdd.added", {
        title: tidied,
        placement: placementName,
      }),
    )
  }

  function expand() {
    // Back from a dialog that added nothing, the cursor is at the title's end (S4).
    fieldEl?.setSelectionRange(title.length, title.length)
    // The dialog goes back to the field, else to the control once the field has closed.
    onExpand(
      firstMounted(
        () => fieldEl,
        () => controlEl,
      ),
      {
        start: { title: tidyTitle(title), placement },
        onAdded: () => {
          close(false)
        },
      },
    )
  }

  const leave = useLeaveAfterPress(
    () => open,
    () => {
      close(false)
    },
  )

  // A press anywhere in the field but its title keeps focus in the title.
  function keepFocus(event: Event) {
    if (event.target !== fieldEl) event.preventDefault()
  }

  const cards = $derived(view === "cards")
</script>

{#if !open}
  <li
    class={cn(
      "flex",
      cards ? "min-h-26 sm:min-h-30" : "border-t p-1 first:border-t-0",
    )}
  >
    <button
      bind:this={controlEl}
      type="button"
      class={cn(
        "flex flex-1 cursor-pointer items-center text-muted-foreground outline-none hover:text-foreground focus-visible:focus-ring",
        cards
          ? "flex-col justify-center gap-1 border border-dashed p-4 hover:border-input"
          : // The plus under the rows' chevrons, the text in line with their titles.
            "min-h-10 gap-2 pr-2 text-left md:gap-3 md:pl-1",
      )}
      onclick={() => {
        open = true
      }}
    >
      <span class="grid size-8 shrink-0 place-items-center">
        <Plus aria-hidden="true" class="size-4" />
      </span>
      <span>
        {translation.t(
          first
            ? "roadmaps.items.quickAdd.first"
            : "roadmaps.items.quickAdd.open",
        )}
      </span>
      <span class="sr-only">
        {translation.t("roadmaps.items.quickAdd.to", {
          placement: placementName,
        })}
      </span>
    </button>
  </li>
{:else}
  <!--
    Escape, focus leaving and a press are the field's as a whole, its title and its
    buttons alike; each of those is a control a keyboard reaches.
  -->
  <li
    bind:this={entryEl}
    class={cn(
      cards
        ? "border border-dashed border-input bg-card p-4"
        : "border-t p-2 first:border-t-0",
    )}
    {...leave}
    onkeydown={(event) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      close(true)
    }}
    onpointerdown={keepFocus}
    onmousedown={keepFocus}
  >
    <form
      class={cn("flex flex-col gap-2", !cards && "md:flex-row md:items-center")}
      onsubmit={add}
    >
      <div class={cn("flex flex-col gap-1.5", !cards && "md:flex-1")}>
        {#if tooLong}
          <FieldError id={errorId} message={tooLongMessage} />
        {/if}
        <div class="relative">
          <Input
            bind:ref={fieldEl}
            value={title}
            aria-label={translation.t("roadmaps.items.quickAdd.field", {
              placement: placementName,
            })}
            aria-invalid={tooLong || undefined}
            aria-describedby={tooLong ? errorId : undefined}
            autocomplete="off"
            enterkeyhint="enter"
            class="pr-11"
            oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
              title = event.currentTarget.value
            }}
          />
          <Tooltip>
            <TooltipTrigger>
              {#snippet child({ props }: { props: Record<string, unknown> })}
                <Button
                  {...props}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={translation.t("roadmaps.items.quickAdd.more")}
                  class="absolute top-1 right-1 text-muted-foreground hover:text-foreground"
                  onclick={(
                    event: MouseEvent & {
                      currentTarget: EventTarget & HTMLButtonElement
                    },
                  ) => {
                    const triggerClick = props.onclick as
                      ((e: MouseEvent) => void) | undefined
                    triggerClick?.(event)
                    expand()
                  }}
                >
                  <Maximize2 aria-hidden="true" />
                </Button>
              {/snippet}
            </TooltipTrigger>
            <TooltipContent>
              {translation.t("roadmaps.items.quickAdd.more")}
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button type="submit">
          {translation.t("roadmaps.items.quickAdd.add")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onclick={() => {
            close(true)
          }}
        >
          {translation.t("common.cancel")}
        </Button>
      </div>
    </form>
  </li>
{/if}
