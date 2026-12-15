<script lang="ts">
  import PinnedFoot from "@/components/layout/pinned-foot.svelte"
  import type { LocalisedText } from "@/domain/roadmap/localised-text"
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import {
    type Conflict,
    NO_CHANGES,
    type RoadmapChanges,
  } from "@/domain/roadmap/roadmap-changes"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import type { ElementGetter } from "@/lib/first-mounted"
  import { localToday } from "@/lib/local-today"

  import ConflictReviewDialog from "./conflict-review-dialog.svelte"
  import { keepMine, openConflicts, takeTheirs } from "./conflicts"
  import DiscardDialog from "./discard-dialog.svelte"
  import PendingBar from "./pending-bar.svelte"
  import { countChanges } from "./pending-changes"
  import {
    usePendingChanges,
    usePendingChangesStore,
  } from "./pending-changes-context.svelte.ts"
  import { discardable, publishAction } from "./pending-changes-store"
  import type { PageItem } from "./pending-types"
  import PublishDialog from "./publish-dialog.svelte"
  import PublishOutcomeNotice from "./publish-outcome-notice.svelte"
  import PublishedStateDialog from "./published-state-dialog.svelte"
  import PublishedStateNotice from "./published-state-notice.svelte"
  import RefusalNotice from "./refusal-notice.svelte"
  import { usePublish } from "./use-publish.svelte.ts"
  import type { PublishedState } from "./use-published-state.svelte.ts"

  interface RoadmapPublishingProps {
    /** The roadmap as last read. */
    roadmap: Roadmap
    /** The page's items (`usePageItems`), which the review draws an order's items from. */
    pageItems: readonly PageItem[]
    /** The roadmap's heading, where focus goes once a review leaves nothing to publish. */
    heading: ElementGetter
    publishedState: PublishedState
    /** The title as shown, including pending edits. */
    title: LocalisedText
  }

  /**
   * Renders the dialog for publishing or unpublishing the roadmap and shows the
   * outcome at the foot of its page (`PinnedFoot`, STY-052). The foot also shows
   * the last save or publish of changes, the pending count, Discard and, while
   * editable, Publish or Save (STY-025, STY-181).
   * Publishing changes asks first, listing what changes and offering to mark the
   * roadmap as updated today (STY-036 S6). It is unavailable, though
   * focusable, while a publish is under way and until every field and order someone else
   * changed is decided in the review (STY-026, STY-050), which opens in a dialog (STY-052
   * D12). After the session has expired it asks to reconnect first, then carries on
   * (STY-057).
   */
  const {
    roadmap,
    pageItems,
    heading,
    publishedState,
    title,
  }: RoadmapPublishingProps = $props()

  const store = usePendingChangesStore()
  const snapshot = usePendingChanges()
  const publish = usePublish(() => roadmap)

  let confirming = $state(false)
  // What the dialog listed when it was confirmed: set then, dropped when it is next asked.
  let confirmed = $state.raw<RoadmapChanges | null>(null)
  let markUpdated = $state(false)
  let discarding = $state(false)
  // Open until closed, though deciding the last field drops the refusal it reviews.
  let reviewing = $state(false)
  // "Publish changes" in the review: the publish dialog opens once the review has gone.
  let publishAfterReview = false
  let outcomeNoticeEl = $state<HTMLDivElement | null>(null)
  let publishedStateNoticeEl = $state<HTMLDivElement | null>(null)
  let discardButtonEl = $state<HTMLButtonElement | null>(null)
  let publishButtonEl = $state<HTMLButtonElement | null>(null)

  const changes = $derived(snapshot.current.changes.get(roadmap.id))
  const count = $derived(countChanges(changes))
  const publishing = $derived(snapshot.current.publishing.has(roadmap.id))
  const outcome = $derived(snapshot.current.notices.get(roadmap.id))
  const action = $derived(publishAction(roadmap))
  const canDiscard = $derived(discardable(snapshot.current, roadmap.id))
  // The store keeps a refusal only while it has something to say.
  const refused = $derived(outcome?.kind === "refused" ? outcome : null)
  const open = $derived(
    refused ? openConflicts(refused.conflicts, changes) : [],
  )
  const deciding = $derived(open.length > 0)

  // A read can remove the last edit or the right to publish it (DEF-010, STY-181).
  // A confirmed dialog stays mounted until its outcome can take focus.
  $effect.pre(() => {
    if (confirming && !confirmed && (count === 0 || !roadmap.canEdit)) {
      confirming = false
    }
    if (reviewing && !roadmap.canEdit) {
      reviewing = false
    }
  })

  // A confirmation is for the page it was given on (the copywriter's page notice).
  $effect(() => {
    const currentStore = store.current
    const id = roadmap.id
    return () => {
      if (currentStore.getSnapshot().notices.get(id)?.kind === "published") {
        currentStore.clearNotice(id)
      }
    }
  })

  // Focus Discard while edits remain, then the heading once the bar is gone.
  const footFocusTarget = () => discardButtonEl ?? heading()
  const dismissOutcome = () => {
    store.current.clearNotice(roadmap.id)
    if (!roadmap.canEdit && outcome?.kind !== "published") {
      footFocusTarget()?.focus()
    }
  }
  const dismissStateFailure = () => {
    publishedState.dismissNotice()
    footFocusTarget()?.focus()
  }

  const decide = (resolve: typeof keepMine) => (conflict: Conflict) => {
    store.current.update(roadmap.id, (pending) => resolve(pending, conflict))
  }

  const confirm = () => {
    if (!roadmap.canEdit) return
    confirmed = changes ?? NO_CHANGES
    void publish(markUpdated ? localToday() : undefined).finally(() => {
      confirming = false
    })
  }

  const ask = useSessionAction(() => {
    if (!roadmap.canEdit) return
    markUpdated = false
    confirmed = null
    confirming = true
  })

  const hasNotices = $derived(
    Boolean(publishedState.notice ?? refused ?? outcome),
  )
  const hasBar = $derived(count > 0 || publishing)
</script>

{#snippet footNotices()}
  {#if publishedState.notice}
    <PublishedStateNotice
      bind:ref={publishedStateNoticeEl}
      notice={publishedState.notice}
      {title}
      onDismiss={!roadmap.canEdit && publishedState.notice.kind === "failed"
        ? dismissStateFailure
        : publishedState.dismissNotice}
    />
  {/if}
  {#if refused}
    <RefusalNotice
      bind:ref={outcomeNoticeEl}
      {action}
      {deciding}
      removed={refused.removed}
      hasPendingChanges={count > 0}
      onReview={roadmap.canEdit
        ? () => {
            reviewing = true
          }
        : null}
      onDismiss={dismissOutcome}
    />
  {/if}
  {#if outcome && outcome.kind !== "refused"}
    {#key `${outcome.kind}-${String(publishing)}`}
      <PublishOutcomeNotice
        bind:ref={outcomeNoticeEl}
        notice={outcome}
        onDismiss={dismissOutcome}
      />
    {/key}
  {/if}
{/snippet}

{#snippet pendingBar()}
  <PendingBar
    {action}
    {count}
    bind:discardButton={discardButtonEl}
    bind:publishButton={publishButtonEl}
    publishHeld={publishing || deciding}
    {publishing}
    discardHeld={!canDiscard}
    onPublish={roadmap.canEdit ? ask : null}
    onDiscard={() => {
      discarding = true
    }}
  />
{/snippet}

<PinnedFoot
  notices={hasNotices ? footNotices : undefined}
  bar={hasBar ? pendingBar : undefined}
/>
<PublishedStateDialog
  state={publishedState}
  {title}
  notice={() => publishedStateNoticeEl ?? outcomeNoticeEl}
  returnTo={() => (roadmap.canPublish ? null : footFocusTarget())}
/>
<ConflictReviewDialog
  open={reviewing}
  onClose={() => {
    reviewing = false
  }}
  finalFocus={() =>
    !roadmap.canEdit
      ? (outcomeNoticeEl?.querySelector<HTMLElement>("button") ??
        outcomeNoticeEl ??
        footFocusTarget() ??
        true)
      : deciding
        ? true
        : (publishButtonEl ?? heading() ?? true)}
  {action}
  conflicts={open}
  {pageItems}
  removed={refused?.removed ?? []}
  hasPendingChanges={count > 0}
  onKeepMine={decide(keepMine)}
  onUseTheirs={decide(takeTheirs)}
  onPublish={() => {
    publishAfterReview = true
    reviewing = false
  }}
  onClosed={() => {
    if (!publishAfterReview) return
    publishAfterReview = false
    ask(publishButtonEl)
  }}
/>
<PublishDialog
  open={confirming}
  {action}
  changes={confirmed ?? changes ?? NO_CHANGES}
  {publishing}
  {markUpdated}
  onMarkUpdatedChange={(checked: boolean) => {
    markUpdated = checked
  }}
  notice={() => outcomeNoticeEl}
  returnTo={() => publishButtonEl ?? footFocusTarget()}
  onConfirm={confirm}
  onCancel={() => {
    confirming = false
  }}
/>
<DiscardDialog
  open={discarding}
  finalFocus={() => footFocusTarget() ?? true}
  onDiscard={() => {
    if (canDiscard) {
      store.current.discard(roadmap.id)
      if (!roadmap.canEdit) {
        store.current.clearNotice(roadmap.id)
        publishedState.dismissNotice()
      }
    }
    discarding = false
  }}
  onCancel={() => {
    discarding = false
  }}
/>
