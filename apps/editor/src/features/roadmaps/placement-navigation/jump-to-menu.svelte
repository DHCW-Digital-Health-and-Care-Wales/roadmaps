<script lang="ts" module>
  import type { PlacementNavigation } from "./use-placement-navigation.svelte.ts"

  export interface JumpToMenuProps {
    navigation: PlacementNavigation
  }
</script>

<script lang="ts">
  import { Check, ChevronDown, TriangleAlert } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
  } from "@/components/ui/dropdown-menu"
  import { useTranslation } from "@/i18n"
  import { useMenuChoice } from "@/lib/use-menu-choice.svelte.ts"

  import JumpTargetLabel from "./jump-target-label.svelte"
  import { type JumpTarget, jumpTargetName } from "./jump-targets"

  /**
   * "Jump to", the jump control narrower than a tablet, beside "Add an item" in a
   * roadmap's header and after More once stuck (STY-065 S7): a menu of the page's jump
   * targets, each with its count and pending mark, the current one ticked. The button
   * names the current one once the page has reached it ("Jump to: Later", STY-053 S3,
   * D8), on one line, the name cut where the row is short of room (STY-060 S5); its
   * accessible name and the open list keep it whole. It fills what holds it. A jump
   * waits for the menu to close, so focus lands on the heading and stays there.
   */
  const { navigation }: JumpToMenuProps = $props()

  const translation = useTranslation()
  const menuChoice = useMenuChoice<JumpTarget>((target) => {
    navigation.jump(target)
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
        variant="secondary"
        class="w-full min-w-0 shrink justify-between"
      >
        <span class="truncate">
          {navigation.current
            ? translation.t("roadmaps.jumpTo.current", {
                name: jumpTargetName(navigation.current, translation.t),
              })
            : translation.t("roadmaps.jumpTo.menu")}
        </span>
        <ChevronDown data-icon="inline-end" aria-hidden="true" />
      </Button>
    {/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent
    align="end"
    class="w-auto min-w-(--bits-dropdown-menu-anchor-width)"
  >
    {#each navigation.summaries as summary (summary.target)}
      {@const isCurrent = summary.target === navigation.current}
      <DropdownMenuItem
        aria-current={isCurrent ? "location" : undefined}
        class="gap-2 py-1.5"
        onSelect={() => {
          menuChoice.choose(summary.target)
        }}
      >
        {#if !isCurrent && summary.target === "unplaced"}
          <TriangleAlert aria-hidden="true" class="text-status-warning-fg" />
        {:else}
          <Check
            aria-hidden="true"
            class={isCurrent ? undefined : "invisible"}
          />
        {/if}
        <JumpTargetLabel {summary} inMenu />
      </DropdownMenuItem>
    {/each}
  </DropdownMenuContent>
</DropdownMenu>
