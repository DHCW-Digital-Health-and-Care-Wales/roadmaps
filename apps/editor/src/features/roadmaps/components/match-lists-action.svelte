<script lang="ts">
  import { CircleAlert, CircleCheck, Info } from "@lucide/svelte"

  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
  } from "@/components/ui/alert-dialog"
  import { Button } from "@/components/ui/button"
  import { canMatchLists, type MatchOutcome } from "@/domain/roadmap/list-match"
  import { localise } from "@/domain/roadmap/localised-text"
  import type { Roadmap } from "@/domain/roadmap/roadmap"
  import { useSessionAction } from "@/features/auth/session-action.svelte.ts"
  import { Trans, useLanguage, useTranslation } from "@/i18n"
  import { isAppError, type AppErrorKind } from "@/lib/errors"

  import { useFailureMessages } from "../failure-messages"
  import { useMatchRoadmap } from "../hooks/use-match-roadmap.svelte.ts"
  import { usePublishTimingKey } from "../publish-timing-key.svelte.ts"
  import ContentText from "./content-text.svelte"

  interface MatchListsActionProps {
    roadmap: Roadmap
  }

  type Notice =
    | { kind: "matched"; published: boolean }
    | { kind: "changed" }
    | { kind: "failed"; error: AppErrorKind }

  const noticeLook = {
    matched: { variant: "success", Icon: CircleCheck },
    changed: { variant: "info", Icon: Info },
    failed: { variant: "destructive", Icon: CircleAlert },
  } as const

  /**
   * "Make it match" for a roadmap out of step with its family or category, and what it
   * came to (STY-030). A published roadmap is told when the public site shows the fix
   * before anything is written (S2); an unpublished one is written at once. Not
   * offered for a family the list doesn't have (S3). Its pending edits are untouched (S4).
   * Pressed after the session has expired, it asks to reconnect first (STY-057).
   */
  const { roadmap }: MatchListsActionProps = $props()

  const translation = useTranslation()
  const failures = useFailureMessages()
  const timingKey = usePublishTimingKey()
  const language = useLanguage()
  const match = useMatchRoadmap()

  let asking = $state(false)
  let notice = $state<Notice | null>(null)

  const title = $derived(localise(roadmap.title, language.current))

  function write() {
    notice = null
    const published = roadmap.published
    match.mutate(roadmap, {
      onSuccess: (outcome: MatchOutcome) => {
        // The app is held, saying the roadmap may now match (DEF-015).
        if (outcome.status === "unconfirmed") return
        notice =
          outcome.status === "matched"
            ? { kind: "matched", published }
            : { kind: "changed" }
      },
      onError: (error) => {
        notice = {
          kind: "failed",
          error: isAppError(error) ? error.kind : "unknown",
        }
      },
      onSettled: () => {
        asking = false
      },
    })
  }

  const choose = useSessionAction(() => {
    if (roadmap.published) asking = true
    else write()
  })
  const confirm = useSessionAction(write)
</script>

<!-- Empty, it takes no gap in the page's column. -->
<div class="flex flex-col gap-4 empty:hidden">
  {#if canMatchLists(roadmap)}
    <div>
      <Button
        variant="secondary"
        disabled={match.isPending}
        focusableWhenDisabled
        aria-busy={match.isPending}
        onclick={(
          event: MouseEvent & {
            currentTarget: EventTarget & HTMLButtonElement
          },
        ) => {
          choose(event.currentTarget)
        }}
      >
        <!-- Names the roadmap for a screen reader, after the visible name. -->
        {translation.t("roadmaps.lists.match.action")}
        <span class="sr-only">{title}</span>
      </Button>
    </div>
  {/if}
  {#if roadmap.familyNotListed}
    <p class="text-body-xs text-muted-foreground">
      {translation.t("roadmaps.lists.match.chooseFamily")}
    </p>
  {/if}
  {#if notice}
    <DismissibleNotice
      role={notice.kind === "failed" ? "alert" : "status"}
      variant={noticeLook[notice.kind].variant}
      Icon={noticeLook[notice.kind].Icon}
      title={notice.kind === "failed"
        ? translation.t("roadmaps.lists.match.notice.failed")
        : undefined}
      onDismiss={() => {
        notice = null
      }}
      class="max-w-2xl"
    >
      <p>
        {#if notice.kind === "failed"}
          {failures.write("lists", notice.error)}
        {:else if notice.kind === "changed"}
          {translation.t("roadmaps.lists.match.notice.changed")}
        {:else}
          <Trans
            i18nKey={notice.published
              ? timingKey("roadmaps.lists.match.notice.matchedPublic")
              : "roadmaps.lists.match.notice.matched"}
          >
            {#snippet title()}
              <ContentText value={roadmap.title} />
            {/snippet}
          </Trans>
        {/if}
      </p>
    </DismissibleNotice>
  {/if}
  <AlertDialog
    open={asking}
    onOpenChange={(next: boolean) => {
      if (!next && !match.isPending) asking = false
    }}
  >
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>
          <Trans i18nKey="roadmaps.lists.match.confirm.title">
            {#snippet title()}
              <ContentText value={roadmap.title} />
            {/snippet}
          </Trans>
        </AlertDialogTitle>
        <AlertDialogDescription>
          {translation.t(timingKey("roadmaps.lists.match.confirm.description"))}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <Button
          disabled={match.isPending}
          focusableWhenDisabled
          aria-busy={match.isPending}
          onclick={(
            event: MouseEvent & {
              currentTarget: EventTarget & HTMLButtonElement
            },
          ) => {
            confirm(event.currentTarget)
          }}
        >
          {translation.t("roadmaps.lists.match.confirm.action")}
        </Button>
        <AlertDialogCancel disabled={match.isPending}>
          {translation.t("common.cancel")}
        </AlertDialogCancel>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</div>
