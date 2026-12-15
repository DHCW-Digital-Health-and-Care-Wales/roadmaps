<script lang="ts" module>
  import type { WriteHold, WriteHoldStore } from "./write-hold-store"

  export interface WriteHoldContentProps {
    held: WriteHold
    store: WriteHoldStore
  }
</script>

<script lang="ts">
  import { LoaderCircle, RotateCw, TriangleAlert } from "@lucide/svelte"
  import { useQueryClient } from "@tanstack/svelte-query"
  import { untrack } from "svelte"

  import { useReturnFocus } from "@/components/layout/use-return-focus.svelte"
  import {
    Alert,
    AlertContent,
    AlertDescription,
    AlertTitle,
  } from "@/components/ui/alert"
  import {
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
  } from "@/components/ui/alert-dialog"
  import { Button } from "@/components/ui/button"
  import SignInAgainLink from "@/features/auth/components/sign-in-again-link.svelte"
  import { useAuth } from "@/features/auth/use-auth.svelte.ts"
  import { useTranslation } from "@/i18n"
  import { toAppError } from "@/lib/errors"

  import { useFailureMessages } from "../failure-messages"
  import { useRoadmapRepositoryFor } from "../roadmap-repository-context.svelte.ts"
  import { readNow } from "./read-back"

  /**
   * What was written, and Refresh, which ends the hold once every read it makes succeeds;
   * one that fails says so and leaves it open. Not connected, it offers Reconnect instead,
   * then refreshes once connected. Mounted afresh for each hold, above the router.
   */
  const { held, store }: WriteHoldContentProps = $props()

  const translation = useTranslation()
  const failures = useFailureMessages()
  const queryClient = useQueryClient()
  // Above the router, and so above `RoadmapScopeContext`: each read held names its
  // tenant, whose repository and keys it reads through (STY-129 S3).
  const repositoryFor = useRoadmapRepositoryFor()
  const auth = useAuth()

  let actionEl = $state<HTMLButtonElement | null>(null)
  // API mode's Sign in again, once the session has ended (STY-109 D12), keeps focus as
  // the button does.
  let linkEl = $state<HTMLAnchorElement | null>(null)

  const connected = $derived(auth.state.status === "connected")
  const signsInAgain = $derived(auth.mode === "api" && !connected)
  const focusTarget = () => (signsInAgain ? linkEl : actionEl)

  const returnFocus = useReturnFocus()

  // Brings focus back to the hold's action whenever the page behind moves it out of every
  // dialog, as a form the write closed does when it gives focus back to its opener. A
  // dialog opened over the hold, such as the session warning, keeps it.
  function keepFocus(event: FocusEvent) {
    if (!(event.target instanceof Element)) return
    if (event.target.closest('[role="dialog"], [role="alertdialog"]')) return
    focusTarget()?.focus({ preventScroll: true })
  }

  // Swapping the button for the link drops focus with the button: it moves to the link.
  $effect(() => {
    const target = focusTarget()
    if (target && document.activeElement === document.body) {
      target.focus({ preventScroll: true })
    }
  })

  const outcome = $derived(held.request.landed ? "landed" : "lost")
  const busy = $derived(
    connected
      ? held.refresh.status === "reading"
      : auth.state.status === "connecting",
  )

  async function read() {
    store.setRefresh({ status: "reading" })
    try {
      // A write held while this reads may have changed what it read: read again.
      for (;;) {
        const current = store.getSnapshot()
        if (!current) return
        if (!(await readNow(queryClient, repositoryFor, current.reads))) {
          store.setRefresh({ status: "idle" })
          return
        }
        if (store.release(current.writes)) return
      }
    } catch (error) {
      store.setRefresh({ status: "failed", error: toAppError(error).kind })
    }
  }

  let wasConnected = untrack(() => connected)
  $effect(() => {
    const now = connected
    if (now && !wasConnected) {
      void read()
    }
    wasConnected = now
  })

  function handleActionClick() {
    if (connected) {
      void read()
    } else {
      // Synchronous inside the click, or the browser blocks the popup (ADR-003).
      auth.connect()
    }
  }
</script>

<svelte:document onfocusin={keepFocus} />

<AlertDialogContent
  initialFocus={focusTarget}
  finalFocus={returnFocus.finalFocus}
>
  <AlertDialogHeader>
    <AlertDialogTitle>
      {translation.t(`roadmaps.hold.title.${outcome}.${held.request.write}`)}
    </AlertDialogTitle>
    <AlertDialogDescription>
      {translation.t(`roadmaps.hold.description.${outcome}`)}{!connected
        ? ` ${translation.t(
            auth.mode === "api"
              ? "roadmaps.hold.signInAgain"
              : "roadmaps.hold.reconnect",
          )}`
        : ""}
    </AlertDialogDescription>
  </AlertDialogHeader>
  {#if connected && held.refresh.status === "failed"}
    <Alert variant="warning">
      <TriangleAlert aria-hidden="true" />
      <AlertContent>
        <AlertTitle>{translation.t("roadmaps.refreshFailed")}</AlertTitle>
        <AlertDescription>
          {failures.load("roadmaps", held.refresh.error)}
        </AlertDescription>
      </AlertContent>
    </Alert>
  {/if}
  <AlertDialogFooter>
    <!-- One button, relabelled, so focus stays on it as the session ends or resumes;
         in API mode, a sign-in in a new tab once it has ended (STY-109 D12). -->
    {#if signsInAgain}
      <SignInAgainLink bind:ref={linkEl} />
    {:else}
      <Button
        bind:ref={actionEl}
        disabled={busy}
        focusableWhenDisabled
        aria-busy={busy}
        onclick={handleActionClick}
      >
        {#if busy}
          <LoaderCircle
            data-icon="inline-start"
            aria-hidden="true"
            class="animate-spin"
          />
        {:else if connected}
          <RotateCw data-icon="inline-start" aria-hidden="true" />
        {/if}
        {connected
          ? translation.t("roadmaps.refresh")
          : translation.t("auth.reconnect")}
      </Button>
    {/if}
  </AlertDialogFooter>
</AlertDialogContent>
