<script lang="ts">
  import {
    ChevronDown,
    Ellipsis,
    Pencil,
    RefreshCw,
    Users,
  } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
  } from "@/components/ui/dropdown-menu"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { useTranslation } from "@/i18n"
  import { useMenuChoice } from "@/lib/use-menu-choice.svelte.ts"
  import { cn } from "@/lib/utils"

  import { publishedStateAction } from "../editing/published-state-action"
  import PublishedStateIcon from "../editing/published-state-icon.svelte"
  import { ITEMS_VIEWS } from "../hooks/use-items-view.svelte.ts"
  import { viewIcon } from "./items-view-icon"
  import type { RoadmapMoreMenuProps } from "./roadmap-more-menu-types"

  type ActionKey =
    | "edit"
    | "refresh"
    | "publishedState"
    | "assignedLeads"
    | "cards"
    | "compact"

  /**
   * "More", in a roadmap's header: "Edit product details", which opens the roadmap
   * dialog (STY-065 S5), Refresh, which reads the page's roadmap data again, and
   * "Unpublish roadmap", or "Publish roadmap" once the header has stuck (STY-052 D6,
   * STY-059 D7), "Assigned leads" for a member who may manage them (STY-180), and, where
   * it is given `viewChoice`, the View group's Cards and Compact, the view in use checked;
   * shown as "…" where `compact`. A member who may not change the
   * roadmap, or not publish it, is offered neither (STY-139 S2). An item's action waits
   * for the menu to close, so focus is back on More, where what it opens returns it.
   * After the session has expired Refresh and the publishing items ask to reconnect
   * first, then carry on (STY-057).
   */
  const {
    fetching,
    onRefresh,
    onEdit,
    publishedState,
    viewChoice,
    assignedLeads,
    compact = false,
    class: className,
  }: RoadmapMoreMenuProps = $props()

  const translation = useTranslation()
  let triggerEl = $state.raw<HTMLButtonElement | null>(null)

  const refresh = useSessionAction(() => {
    onRefresh()
  })
  const askPublishedState = useSessionAction(() => {
    publishedState?.ask()
  })

  function runAction(chosen: ActionKey, from: HTMLElement | null) {
    switch (chosen) {
      case "edit":
        // It writes nothing, so it never asks to reconnect.
        onEdit?.(from)
        return
      case "refresh":
        refresh(from)
        return
      case "publishedState":
        askPublishedState(from)
        return
      case "assignedLeads":
        // It opens a panel, whose own changes ask to reconnect.
        assignedLeads?.onShow(from)
        return
      case "cards":
        viewChoice?.onChoose("cards")
        return
      case "compact":
        viewChoice?.onChoose("compact")
        return
    }
  }

  const menuChoice = useMenuChoice<ActionKey>((chosen) => {
    runAction(chosen, triggerEl)
  })
</script>

<DropdownMenu
  onOpenChangeComplete={(open: boolean) => {
    menuChoice.onOpenChangeComplete(open)
  }}
>
  <DropdownMenuTrigger>
    {#snippet child({ props })}
      <Button
        {...props}
        bind:ref={triggerEl}
        variant="secondary"
        aria-busy={fetching}
        class={cn(compact && "gap-1", className)}
      >
        {#if fetching}
          <RefreshCw
            data-icon="inline-start"
            aria-hidden="true"
            class="animate-spin"
          />
        {:else if compact}
          <Ellipsis data-icon="inline-start" aria-hidden="true" />
        {/if}
        <span class={cn(compact && "sr-only")}>
          {translation.t("roadmaps.more")}
        </span>
        <ChevronDown data-icon="inline-end" aria-hidden="true" />
      </Button>
    {/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent align="end" class="w-auto">
    {#if onEdit}
      <DropdownMenuItem
        onSelect={() => {
          menuChoice.choose("edit")
        }}
      >
        <Pencil aria-hidden="true" />
        {translation.t("roadmaps.editDetails")}
      </DropdownMenuItem>
    {/if}
    <DropdownMenuItem
      disabled={fetching}
      onSelect={() => {
        menuChoice.choose("refresh")
      }}
    >
      <RefreshCw aria-hidden="true" class={cn(fetching && "animate-spin")} />
      {translation.t("roadmaps.refresh")}
    </DropdownMenuItem>
    {#if assignedLeads}
      <DropdownMenuItem
        onSelect={() => {
          menuChoice.choose("assignedLeads")
        }}
      >
        <Users aria-hidden="true" />
        {assignedLeads.count === undefined
          ? translation.t("roadmaps.assignedLeads.menu")
          : translation.t("roadmaps.assignedLeads.menuCount", {
              total: assignedLeads.count,
            })}
      </DropdownMenuItem>
    {/if}
    {#if publishedState}
      {@const verb = publishedStateAction(publishedState)}
      <DropdownMenuItem
        disabled={!publishedState.available}
        onSelect={() => {
          menuChoice.choose("publishedState")
        }}
      >
        <PublishedStateIcon action={verb} aria-hidden="true" />
        {translation.t(`roadmaps.publishRoadmap.action.${verb}`)}
      </DropdownMenuItem>
    {/if}
    {#if viewChoice}
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          {translation.t("roadmaps.view.label")}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup value={viewChoice.current}>
          {#each ITEMS_VIEWS as each (each)}
            {@const Icon = viewIcon(each)}
            <DropdownMenuRadioItem
              value={each}
              closeOnClick
              onSelect={() => {
                menuChoice.choose(each)
              }}
            >
              <Icon aria-hidden="true" />
              {translation.t(`roadmaps.view.${each}`)}
            </DropdownMenuRadioItem>
          {/each}
        </DropdownMenuRadioGroup>
      </DropdownMenuGroup>
    {/if}
  </DropdownMenuContent>
</DropdownMenu>
