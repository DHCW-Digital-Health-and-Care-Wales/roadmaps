<script lang="ts">
  import { Info } from "@lucide/svelte"

  import { AlertDialog } from "@/components/ui/alert-dialog"
  import { Button } from "@/components/ui/button"

  import { provideAppInfo } from "./app-info"
  import DismissibleNotice from "./dismissible-notice.svelte"
  import HeaderOnlyShell from "./header-only-shell.svelte"
  import InsetText from "./inset-text.svelte"
  import { LEFT_OUT } from "./left-out"
  import { useFocusOnFrameChange } from "./main-focus.svelte"
  import { MAIN_ID } from "./main-landmark"
  import NotFoundPage from "./not-found-page.svelte"
  import PinnedFoot from "./pinned-foot.svelte"
  import { usePinnedHeight } from "./pinning.svelte"
  import ReturnFocusDialog from "./return-focus-dialog.test.harness.svelte"
  import SkipLink from "./skip-link.svelte"
  import StickyHeader from "./sticky-header.svelte"
  import UnpublishedAnnouncement from "./unpublished-announcement.svelte"

  export type HarnessMode =
    | "sticky-header"
    | "pinned-foot"
    | "unpublished-announcement"
    | "skip-link"
    | "return-focus"
    | "rescue-and-frame-focus"
    | "misc"

  interface Props {
    mode: HarnessMode
    unpublishedCount?: number | undefined
    frame?: string | undefined
    showDisappearingButton?: boolean | undefined
    showNotice?: boolean | undefined
    showBar?: boolean | undefined
    onDismissNotice?: (() => void) | undefined
    returnFocusExplicitTarget?: boolean | undefined
  }

  const {
    mode,
    unpublishedCount = 0,
    frame = "workspace",
    showDisappearingButton = true,
    showNotice = true,
    showBar = true,
    onDismissNotice,
    returnFocusExplicitTarget = false,
  }: Props = $props()

  const pinnedTop = usePinnedHeight("top")
  const pinnedBottom = usePinnedHeight("bottom")

  let mainEl = $state<HTMLElement | null>(null)
  let dialogOpen = $state(false)
  let openerGone = $state(false)
  let explicitTargetEl = $state<HTMLButtonElement | null>(null)

  provideAppInfo({ version: "test" })
  useFocusOnFrameChange(() => frame)
</script>

{#if mode === "sticky-header"}
  <output data-testid="pinned-top">{pinnedTop.current}</output>
  <StickyHeader>
    {#snippet children(stuck: boolean)}
      <button type="button">Menu</button>
      <div {...stuck ? LEFT_OUT : {}}>
        <button type="button">Details action</button>
      </div>
      <button type="button">Add an item</button>
    {/snippet}
  </StickyHeader>
{:else if mode === "pinned-foot"}
  <output data-testid="pinned-bottom">{pinnedBottom.current}</output>
  <PinnedFoot>
    {#snippet notices()}
      {#if showNotice}
        <p>Saved notice</p>
      {/if}
    {/snippet}
    {#snippet bar()}
      {#if showBar}
        <button type="button">Publish</button>
      {/if}
    {/snippet}
  </PinnedFoot>
{:else if mode === "unpublished-announcement"}
  <UnpublishedAnnouncement count={unpublishedCount} />
{:else if mode === "skip-link"}
  <SkipLink main={mainEl} />
  <main bind:this={mainEl} id={MAIN_ID} tabindex="-1">
    <p>Content</p>
  </main>
{:else if mode === "return-focus"}
  <main id={MAIN_ID} tabindex="-1">
    {#if !openerGone}
      <button
        type="button"
        onclick={() => {
          dialogOpen = true
        }}
      >
        Open dialog
      </button>
    {/if}
    <button bind:this={explicitTargetEl} type="button">Explicit target</button>
    <button
      type="button"
      onclick={() => {
        openerGone = true
      }}
    >
      Remove opener
    </button>
  </main>
  <AlertDialog
    open={dialogOpen}
    onOpenChange={(next: boolean) => {
      dialogOpen = next
    }}
  >
    {#if dialogOpen}
      <ReturnFocusDialog
        target={returnFocusExplicitTarget ? explicitTargetEl : undefined}
      />
    {/if}
  </AlertDialog>
{:else if mode === "rescue-and-frame-focus"}
  {#key frame}
    <HeaderOnlyShell>
      {#snippet headerActions()}
        <Button variant="header" size="sm">Account</Button>
      {/snippet}
      {#if showDisappearingButton}
        <button type="button">Connect</button>
      {/if}
      <p>Frame: {frame}</p>
    </HeaderOnlyShell>
  {/key}
{:else}
  <DismissibleNotice
    variant="info"
    Icon={Info}
    title="Notice title"
    onDismiss={onDismissNotice}
  >
    {#snippet action()}
      <Button size="sm">Retry</Button>
    {/snippet}
    Notice body
  </DismissibleNotice>
  <InsetText tone="info">Supporting note</InsetText>
  <NotFoundPage />
{/if}
