<script lang="ts">
  import type { Snippet } from "svelte"

  import AppFooter from "./app-footer.svelte"
  import AppHeader from "./app-header.svelte"
  import { focusOnNavigation, rescueFocus } from "./main-focus.svelte"
  import { MAIN_ID } from "./main-landmark"
  import PageContainer from "./page-container.svelte"
  import PhaseBanner from "./phase-banner.svelte"
  import SkipLink from "./skip-link.svelte"

  export interface HeaderOnlyShellProps {
    /** Header controls, composed by the root route, as `AppShell`'s. */
    headerActions: Snippet
    children: Snippet
  }

  /**
   * The page frame outside any tenant's workspace (STY-109 D4): sign-in, a refusal, "No
   * organisation access" and what follows a sign-in. `AppShell`'s skip link, header, phase
   * banner, main landmark and footer, with no navigation, drawer or search, since there is
   * nothing yet to navigate.
   */
  const { headerActions, children }: HeaderOnlyShellProps = $props()

  let mainEl = $state.raw<HTMLElement | null>(null)
  const focusMainOnNav = focusOnNavigation()
</script>

<div class="flex min-h-svh flex-col">
  <SkipLink main={mainEl} />
  <AppHeader actions={headerActions} />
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
    class="flex flex-1 flex-col bg-muted outline-none"
  >
    <PageContainer class="flex flex-1 flex-col pt-6 pb-8 sm:pt-8">
      {@render children()}
    </PageContainer>
  </main>
  <AppFooter />
</div>
