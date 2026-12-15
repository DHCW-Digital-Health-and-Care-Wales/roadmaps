<script lang="ts" module>
  import type { WarningKind } from "../use-session-warning.svelte.ts"

  export interface SessionWarningContentProps {
    kind: WarningKind
    secondsLeft: number
    onStay: () => void
    onDisconnect: () => void
  }
</script>

<script lang="ts">
  import { X } from "@lucide/svelte"
  import { untrack } from "svelte"

  import { useReturnFocus } from "@/components/layout/use-return-focus.svelte.ts"
  import {
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
  } from "@/components/ui/alert-dialog"
  import { Button } from "@/components/ui/button"
  import { formatDuration, useTranslation } from "@/i18n"

  import SignInAgainLink from "./sign-in-again-link.svelte"

  /** What follows the countdown, by warning. */
  const afterwards = {
    sheets: "auth.sessionWarning.afterwards",
    idle: "auth.sessionWarning.afterwardsApi",
    limit: "auth.sessionWarning.limitAfterwards",
  } as const satisfies Record<WarningKind, string>

  /**
   * The moment the countdown is announced: each whole minute, then at 30 seconds. Between
   * them it stays the same, so the live region is not re-read every second.
   */
  function announcedAt(secondsLeft: number): number {
    if (secondsLeft <= 30) return 30
    return Math.ceil(secondsLeft / 60) * 60
  }

  /** Mounted afresh each time the warning opens, so each opening announces anew. */
  const {
    kind,
    secondsLeft,
    onStay,
    onDisconnect,
  }: SessionWarningContentProps = $props()

  const translation = useTranslation()
  const returnFocus = useReturnFocus()

  // Stay signed in, or Sign in again at the limit: whichever is there takes focus.
  let stayButtonRef = $state<HTMLButtonElement | null>(null)
  let signInLinkRef = $state<HTMLAnchorElement | null>(null)

  const endsIn = $derived(
    kind === "limit"
      ? ("auth.sessionWarning.limitIn" as const)
      : ("auth.sessionWarning.endsIn" as const),
  )

  // Opening reads the title and description, the time included, so nothing is announced
  // until the next moment. Then the time left as that moment was reached, which a
  // throttled background tab may reach late.
  const moment = $derived(announcedAt(secondsLeft))
  let lastMoment = untrack(() => announcedAt(secondsLeft))
  let announcedSeconds = $state<number | null>(null)

  $effect.pre(() => {
    if (lastMoment !== moment) {
      lastMoment = moment
      announcedSeconds = untrack(() => secondsLeft)
    }
  })
</script>

<AlertDialogContent
  initialFocus={() => (kind === "limit" ? signInLinkRef : stayButtonRef)}
  finalFocus={returnFocus.finalFocus}
>
  <AlertDialogHeader class="pr-8">
    <AlertDialogTitle>
      {translation.t("auth.sessionWarning.title")}
    </AlertDialogTitle>
    <AlertDialogDescription>
      {translation.t(endsIn, {
        remaining: formatDuration(secondsLeft, translation.t),
      })}
      {translation.t(afterwards[kind])}
    </AlertDialogDescription>
  </AlertDialogHeader>
  <p role="status" class="sr-only">
    {#if announcedSeconds !== null}
      {translation.t(endsIn, {
        remaining: formatDuration(announcedSeconds, translation.t),
      })}
    {/if}
  </p>
  <AlertDialogFooter>
    {#if kind === "limit"}
      <SignInAgainLink bind:ref={signInLinkRef} />
    {:else}
      <Button bind:ref={stayButtonRef} onclick={onStay}>
        {translation.t(
          kind === "idle"
            ? "auth.sessionWarning.staySignedIn"
            : "auth.sessionWarning.stayConnected",
        )}
      </Button>
    {/if}
    <Button variant="secondary" onclick={onDisconnect}>
      {translation.t(
        kind === "sheets" ? "auth.disconnect" : "auth.api.signOut",
      )}
    </Button>
  </AlertDialogFooter>
  <AlertDialogCancel
    variant="ghost"
    size="icon-sm"
    class="absolute top-4 right-4"
    aria-label={translation.t("common.close")}
  >
    <X aria-hidden="true" />
  </AlertDialogCancel>
</AlertDialogContent>
