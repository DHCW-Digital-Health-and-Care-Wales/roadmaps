<script lang="ts" module>
  import type { Attachment } from "svelte/attachments"

  /**
   * How the navigation is drawn: in `full`, beside the page or in its drawer, or folded to
   * a `rail` of icons, each named for assistive technology (STY-054 D5).
   */
  export type NavigationForm = "full" | "rail"

  /**
   * Sets `--navigation-width` on the shell frame via CSSOM while the desktop navigation
   * stands open beside the page (ADR-010, CSP `style-src 'self'`), removing it when folded
   * or narrow so the stylesheet's default takes over.
   */
  function navigationWidth(openWidth: number | null): Attachment<HTMLElement> {
    return (node) => {
      if (openWidth === null) return
      node.style.setProperty("--navigation-width", `${String(openWidth)}px`)
      return () => {
        node.style.removeProperty("--navigation-width")
      }
    }
  }
</script>

<script lang="ts">
  import type { Snippet } from "svelte"
  import { MediaQuery } from "svelte/reactivity"

  import { createSheetHandle } from "@/components/ui/sheet"
  import { DESKTOP_WIDTH } from "@/lib/media-queries"

  import AppFooter from "./app-footer.svelte"
  import AppHeader from "./app-header.svelte"
  import { focusOnNavigation, rescueFocus } from "./main-focus.svelte"
  import { MAIN_ID } from "./main-landmark"
  import NavigationDrawer from "./navigation-drawer.svelte"
  import { setNavigationDrawerContext } from "./navigation-drawer-context"
  import NavigationMenuButton from "./navigation-menu-button.svelte"
  import {
    readNavigationFolded,
    readNavigationWidth,
    storeNavigationFolded,
    storeNavigationWidth,
  } from "./navigation-preference"
  import NavigationSidebar from "./navigation-sidebar.svelte"
  import PageContainer from "./page-container.svelte"
  import PhaseBanner from "./phase-banner.svelte"
  import SkipLink from "./skip-link.svelte"
  import UnpublishedAnnouncement from "./unpublished-announcement.svelte"
  import { setUnpublishedRoadmapsContext } from "./unpublished-roadmaps-context"

  export interface AppShellProps {
    /** Header controls, composed by the root route. */
    headerActions: Snippet
    /**
     * The navigation's destinations in `form`, composed by the root route; `openNavigation`
     * opens a rail, remembered as open, for its count's circle (STY-063 S7).
     */
    navigation: Snippet<[form: NavigationForm, openNavigation: () => void]>
    /**
     * The navigation's search in `form`, at the start of its top row, composed by the root
     * route (STY-061); `openNavigation` opens a rail, remembered as open, for its spyglass.
     */
    navigationSearch: Snippet<
      [form: NavigationForm, openNavigation: () => void]
    >
    /** Above the navigation, in `form`: whose workspace it is (STY-109 Design 1A). */
    navigationHead?: Snippet<[form: NavigationForm]> | undefined
    /**
     * How many roadmaps have unpublished changes: the menu buttons carry a dot and say so
     * while it is above 0 (STY-055 D4), and a screen reader is told when it changes (S4).
     * The navigation draws its own count. A prop, not a context from the route, so a shell
     * without a count is a type error.
     */
    unpublishedRoadmaps: number
    children: Snippet
  }

  /**
   * Page frame, DHCW's dashboard shell (ADR-010, STY-054): skip link, the navigation, then
   * DHCW's header as its top bar, phase banner, the main landmark (which keeps focus) and
   * footer. Every page sits in DHCW's wide container with its main-wrapper spacing, so a
   * page renders its content only.
   *
   * On a desktop the navigation stands at the left, full height as the page scrolls past
   * (D7), open or folded to a rail; `--navigation-width` says how wide (an open one's is
   * dragged, STY-064), so the bars pinned to the screen start where it ends. Narrower, it is
   * a drawer, opened by the menu button at the start of the top bar and of a roadmap's
   * sticky strip (D8, D9).
   */
  const {
    headerActions,
    navigation,
    navigationSearch,
    navigationHead,
    unpublishedRoadmaps,
    children,
  }: AppShellProps = $props()

  let mainEl = $state.raw<HTMLElement | null>(null)
  const focusMainOnNav = focusOnNavigation()

  const desktop = new MediaQuery(DESKTOP_WIDTH)

  // The navigation's fold on a desktop, remembered on this device (STY-054 D5).
  let folded = $state(readNavigationFolded())
  function setFolded(next: boolean) {
    folded = next
    storeNavigationFolded(next)
  }

  // The open navigation's width on a desktop, in px, dragged or keyed; its edge keeps it
  // on this device when the Product Lead lets go (STY-064 D3). While open it sets
  // `--navigation-width` on the frame via CSSOM attachment (ADR-010).
  let width = $state(readNavigationWidth())
  const desktopOpenWidth = $derived(desktop.current && !folded ? width : null)

  const drawer = createSheetHandle()
  const form = $derived<NavigationForm>(folded ? "rail" : "full")
  function openNavigation() {
    setFolded(false)
  }

  // Close the phone drawer when crossing to desktop so resizing back to a phone does not
  // unexpectedly re-open it.
  $effect.pre(() => {
    if (desktop.current) drawer.close()
  })

  setNavigationDrawerContext(() => (desktop.current ? null : drawer))
  setUnpublishedRoadmapsContext(() => unpublishedRoadmaps)
</script>

{#snippet sidebarHead()}
  {@render navigationHead?.(form)}
{/snippet}

{#snippet drawerHead()}
  {@render navigationHead?.("full")}
{/snippet}

<!--
  Sets `--navigation-width` (globals.css) while the navigation stands beside the page;
  an open one's is the dragged width (`width`).
-->
<div
  class="flex min-h-svh"
  {@attach navigationWidth(desktopOpenWidth)}
  data-navigation={desktop.current ? (folded ? "folded" : "open") : undefined}
>
  <SkipLink main={mainEl} />
  <UnpublishedAnnouncement count={unpublishedRoadmaps} />
  {#if desktop.current}
    <NavigationSidebar
      {folded}
      onFoldedChange={setFolded}
      {width}
      onResize={(next: number) => {
        width = next
      }}
      onResizeEnd={storeNavigationWidth}
      head={navigationHead ? sidebarHead : undefined}
    >
      {#snippet search()}
        {@render navigationSearch(form, openNavigation)}
      {/snippet}
      {@render navigation(form, openNavigation)}
    </NavigationSidebar>
  {:else}
    <NavigationDrawer
      handle={drawer}
      page={mainEl}
      head={navigationHead ? drawerHead : undefined}
    >
      {#snippet search()}
        {@render navigationSearch("full", openNavigation)}
      {/snippet}
      {@render navigation("full", openNavigation)}
    </NavigationDrawer>
  {/if}
  <!--
    Its foot clears the pinned foot's height, inside the row the navigation sticks in,
    so the navigation stays full height to the page's end (D7).
  -->
  <div class="flex min-w-0 flex-1 flex-col pb-(--pinned-bottom)">
    <AppHeader actions={headerActions}>
      {#snippet start()}
        <NavigationMenuButton variant="header" />
      {/snippet}
    </AppHeader>
    <!-- Its button goes with it: focus carries on from the page. -->
    <PhaseBanner
      onDismiss={() => {
        mainEl?.focus({ preventScroll: true })
      }}
    />
    <main
      bind:this={mainEl}
      {@attach focusMainOnNav}
      {@attach rescueFocus}
      id={MAIN_ID}
      tabindex="-1"
      class="flex flex-1 flex-col outline-none"
    >
      <PageContainer class="flex flex-1 flex-col pt-6 pb-8 sm:pt-8">
        {@render children()}
      </PageContainer>
    </main>
    <AppFooter />
  </div>
</div>
