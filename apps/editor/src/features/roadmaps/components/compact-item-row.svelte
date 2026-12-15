<script lang="ts">
  import { ChevronRight } from "@lucide/svelte"
  import type { Snippet } from "svelte"
  import { MediaQuery } from "svelte/reactivity"

  import { Button } from "@/components/ui/button"
  import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
  } from "@/components/ui/collapsible"
  import { localise } from "@/domain/roadmap/localised-text"
  import type { Organisation } from "@/domain/roadmap/organisation"
  import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
  import { useLanguage, useTranslation } from "@/i18n"
  import { TABLET_WIDTH } from "@/lib/media-queries"
  import { cn } from "@/lib/utils"

  import ContentText from "./content-text.svelte"
  import HorizonFlag from "./horizon-flag.svelte"
  import ItemFields from "./item-fields.svelte"
  import { STRUCK_TEXT_CLASSES } from "./struck-text"

  /**
   * Where a flag or a tag sits on a desktop's line: its 26px tag (a 20px line, 4px of
   * padding, 2px of border) centred on the line's 32px, as a Move or an Edit fills it. Set
   * from the top, not centred, so it stays put as the row opens and its title or flag wraps
   * onto more lines (STY-075 S4).
   */
  const ON_THE_LINE_CLASSES = "pt-0.75"
  const WHOLE_CLASSES = "wrap-break-word whitespace-pre-line"

  interface CompactItemRowProps {
    item: RoadmapItem
    /** The organisation list, which the item's `organisationIds` name (ADR-014). */
    organisations: readonly Organisation[]
    /** Its pending tag, "Changed" or "New", if it has one. */
    tag?: Snippet | undefined
    /**
     * Move and Edit, at the row's end: in words on a desktop's line (`wide`), as icons on
     * a phone's (D12). None for a member who may not change the roadmap (STY-139 S2).
     */
    actions?: Snippet<[wide: boolean]> | undefined
    /**
     * "Undo changes" and Remove, or "Undo removal", at the foot of the opened row; none,
     * as `actions`.
     */
    drop?: Snippet | undefined
    /**
     * Whether its text is struck through, as an item removed and not yet published is
     * (STY-049 S2): its controls are not.
     */
    struck?: boolean | undefined
    /**
     * Opens the row, shut or not, as focus is sent to a control at its foot: one drawn
     * afresh in another list, as a read that moves its item draws it, starts shut.
     */
    reveal?: boolean | undefined
    /**
     * The moved mark's label, on the item last moved (STY-071): beside the pending tag,
     * before it, on one line, with the mark's edge round the row.
     */
    mark?: Snippet | undefined
    /**
     * The view transition name its travel after a move pairs it by (STY-072,
     * `travelNames`); with the moved `mark`, it travels raised above the others.
     */
    travelName?: string | undefined
    /** Focus has come to one of its controls (bubbling focusin). */
    onfocusin?:
      | ((event: FocusEvent & { currentTarget: HTMLLIElement }) => void)
      | undefined
  }

  /**
   * A roadmap item as a row of the compact view (STY-067): a chevron that opens the row
   * in place, its title as a heading, then Move and Edit, always at the row's end. From
   * a tablet's width one line that never wraps (S4): the title, then the start of its
   * description in the room the title leaves, each cut with an ellipsis, then an
   * unplaced item's flag, cut within a quarter of the line, and the moved mark's label and
   * the pending tag (STY-071 S3); each keeps its whole text for assistive technology.
   * Narrower, the title on the lines it needs, with no description, the flag under it, then
   * the label and the tag together on one line (S5, D10; STY-075 S3). Nothing on a
   * desktop's line moves as the row opens or closes (STY-075 S4).
   *
   * The chevron is a Collapsible's trigger, stretched across the whole line (STY-069), so
   * a press anywhere on it but Move and Edit opens and closes the row, and the chevron is
   * still the one control a keyboard or a screen reader reaches. The text sits under the
   * stretch, so it can't be selected.
   *
   * Opened, its title and its flag show whole, then every field the item has, as a card
   * labels and cuts them (S6, S7), and `drop`. Without `actions` and `drop`, it draws no
   * place for them, and still opens and closes (STY-139 S2). Its text is struck through
   * when `struck`.
   * Each row opens and closes by itself; it starts closed, as the view does when it is
   * drawn again (D11). A list item, for a list of rows.
   */
  const {
    item,
    organisations,
    tag,
    actions,
    drop,
    struck = false,
    reveal = false,
    mark,
    travelName,
    onfocusin,
  }: CompactItemRowProps = $props()

  const translation = useTranslation()
  const language = useLanguage()
  const wide = new MediaQuery(TABLET_WIDTH)
  let open = $state(false)

  $effect.pre(() => {
    if (reveal && !open) open = true
  })

  const title = $derived(localise(item.title, language.current))
  const horizon = $derived(item.writtenHorizon)
  const struckClasses = $derived(struck ? STRUCK_TEXT_CLASSES : undefined)
</script>

<Collapsible
  {open}
  onOpenChange={(next: boolean) => {
    open = next
  }}
>
  {#snippet child({ props })}
    <li
      {...props}
      class={cn(
        // Opaque, as its list is, so it hides the rows it passes as it travels.
        "border-t bg-card first:border-t-0",
        mark &&
          "relative z-1 shadow-moved-mark-row [view-transition-class:moved-item]",
      )}
      style:view-transition-name={travelName}
      {onfocusin}
    >
      <div
        class={cn(
          "relative flex",
          // Always from the top, so what sits on the line keeps its place as the row opens
          // and its title wraps (STY-075 S4): see `ON_THE_LINE_CLASSES`.
          wide.current
            ? "min-h-12 items-start gap-3 py-2 pr-3 pl-2"
            : "items-start gap-2 py-2 pr-2 pl-1",
        )}
      >
        <CollapsibleTrigger>
          {#snippet child({ props: triggerProps })}
            <Button
              {...triggerProps}
              variant="ghost"
              size="icon-sm"
              class="cursor-pointer after:absolute after:inset-0 active:not-aria-[haspopup]:translate-none"
            >
              <ChevronRight
                aria-hidden="true"
                class={cn("transition-transform", open && "rotate-90")}
              />
              <span class="sr-only">
                {translation.t(
                  open ? "roadmaps.items.row.hide" : "roadmaps.items.row.show",
                  { item: title },
                )}
              </span>
            </Button>
          {/snippet}
        </CollapsibleTrigger>
        {#if wide.current}
          <div
            class={cn(
              "flex min-w-0 flex-1 items-baseline gap-3 py-1",
              struckClasses,
            )}
          >
            <h3
              class={cn(
                "min-w-0 text-body font-bold",
                open ? WHOLE_CLASSES : "truncate",
              )}
            >
              <ContentText value={item.title} />
            </h3>
            {#if !open && item.description}
              <p
                class="min-w-0 flex-1 basis-0 truncate text-body-xs text-muted-foreground"
              >
                <ContentText value={item.description} />
              </p>
            {/if}
          </div>
          {#if horizon !== null}
            <div
              class={cn(
                "flex max-w-1/4 min-w-0",
                ON_THE_LINE_CLASSES,
                struckClasses,
              )}
            >
              <HorizonFlag writtenHorizon={horizon} cut={!open} />
            </div>
          {/if}
          {#if mark ?? tag}
            <div class={cn("flex shrink-0 gap-2", ON_THE_LINE_CLASSES)}>
              {@render mark?.()}
              {@render tag?.()}
            </div>
          {/if}
        {:else}
          <div class="flex min-w-0 flex-1 flex-col items-start gap-1.5 py-1">
            <h3 class={cn("text-body font-bold", WHOLE_CLASSES, struckClasses)}>
              <ContentText value={item.title} />
            </h3>
            {#if horizon !== null}
              <div class={struckClasses}>
                <HorizonFlag writtenHorizon={horizon} />
              </div>
            {/if}
            {#if mark ?? tag}
              <div class="flex flex-wrap gap-2">
                {@render mark?.()}
                {@render tag?.()}
              </div>
            {/if}
          </div>
        {/if}
        {#if actions}
          <div class="relative z-10 flex shrink-0 gap-2">
            {@render actions(wide.current)}
          </div>
        {/if}
      </div>
      <CollapsibleContent
        class={cn(
          "flex flex-col gap-3",
          // Under the title: the row's left padding, the 32px chevron and the gap.
          wide.current ? "pr-4 pb-4 pl-13" : "pr-3 pb-3 pl-11",
        )}
      >
        <div class={struckClasses}>
          <ItemFields {item} {organisations} columns={wide.current} />
        </div>
        {#if drop}
          <div class="flex">{@render drop()}</div>
        {/if}
      </CollapsibleContent>
    </li>
  {/snippet}
</Collapsible>
