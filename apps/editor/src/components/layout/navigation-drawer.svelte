<script lang="ts">
  import { X } from "@lucide/svelte"
  import type { Snippet } from "svelte"

  import { Button } from "@/components/ui/button"
  import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetTitle,
  } from "@/components/ui/sheet"
  import { useTranslation } from "@/i18n"
  import { isPlainClick } from "@/lib/plain-click"

  import type { NavigationDrawerHandle } from "./navigation-drawer-context"
  import NavigationLandmark from "./navigation-landmark.svelte"

  export interface NavigationDrawerProps {
    handle: NavigationDrawerHandle
    /** Where focus goes once a link in the drawer is chosen: the page it leads to. */
    page: HTMLElement | null
    /** The search, sharing the top row with Close menu (STY-061 S10, D5). */
    search: Snippet
    /** Above the top row: whose workspace this is, in API mode (STY-109 Design 1A). */
    head?: Snippet | undefined
    children: Snippet
  }

  /**
   * A link in the drawer was pressed to open its page here: a plain click, as the router
   * follows; one with a modifier key opens it elsewhere, leaving this page as it is.
   */
  function isPlainLinkClick(event: MouseEvent): boolean {
    return (
      isPlainClick(event) &&
      event.target instanceof Element &&
      !!event.target.closest("a[href]")
    )
  }

  /**
   * The navigation as a drawer over the page, from the screen's left edge (STY-054 S5): a
   * modal dialog, so focus stays in it while it is open. Closing it returns focus to the
   * menu button that opened it, unless a link was chosen: then it closes and focus moves
   * to the page, as on any navigation (S1). Its top row holds the search and Close menu,
   * so "Menu" names it without showing (STY-061 D5); it opens with focus on Close menu, so
   * a phone's keyboard stays shut until the search is chosen (D7).
   */
  const { handle, page, search, head, children }: NavigationDrawerProps =
    $props()
  const { t } = useTranslation()

  let chosen = false
  let closeButton = $state<HTMLButtonElement | null>(null)

  // Back to the menu button that opened it, unless a link was chosen. Read more than once
  // as it closes, so the choice clears only as it opens. Focus is moved to the page once
  // closed so the drawer does not fall back to the first tabbable control inside `<main>`.
  const returnToMenuButton = () => !chosen
</script>

<Sheet
  {handle}
  onOpenChange={(open: boolean) => {
    if (open) chosen = false
  }}
  onOpenChangeComplete={(open: boolean) => {
    if (!open && chosen) page?.focus({ preventScroll: true })
  }}
>
  <SheetContent
    class="border-r border-sidebar-border bg-sidebar text-sidebar-foreground"
    onclick={(event: MouseEvent) => {
      if (!isPlainLinkClick(event)) return
      chosen = true
      handle.close()
    }}
    initialFocus={() => closeButton}
    finalFocus={returnToMenuButton}
  >
    <SheetTitle class="sr-only">
      {t("layout.navigation.menu")}
    </SheetTitle>
    {@render head?.()}
    <NavigationLandmark>
      {#snippet top()}
        {@render search()}
        <SheetClose>
          {#snippet child({ props })}
            <Button
              {...props}
              bind:ref={closeButton}
              variant="header"
              size="icon"
              class="ms-auto shrink-0"
            >
              <X aria-hidden="true" />
              <span class="sr-only">
                {t("layout.navigation.closeMenu")}
              </span>
            </Button>
          {/snippet}
        </SheetClose>
      {/snippet}
      {@render children()}
    </NavigationLandmark>
  </SheetContent>
</Sheet>
