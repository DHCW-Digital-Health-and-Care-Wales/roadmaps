<script lang="ts" module>
  import type { AppError } from "@/lib/errors"

  import type { LoadSubject } from "../failure-messages"

  export interface RoadmapsErrorStateProps {
    error: AppError
    /**
     * `panel` replaces the content (nothing loaded yet); `alert` sits above roadmaps
     * loaded earlier, which may now be out of date.
     */
    variant: "panel" | "alert"
    /** Refetches; offered only for retryable errors. */
    onRetry: () => void
    /** A refetch is in flight. */
    retrying: boolean
    /**
     * The panel title's element: a heading level, or `div` for a panel inside a section
     * whose own heading is smaller than a heading's title would be (STY-170 D22). An
     * `alert`'s title is never a heading.
     */
    titleAs?: "h1" | "h2" | "div" | undefined
    /**
     * What couldn't be read: the roadmap list (the default), one roadmap's items, the
     * roadmaps with the family and category lists, a tenant's members, the assigned leads
     * of a roadmap or of the roadmap list's cards, or the reader's assigned roadmaps.
     */
    subject?: LoadSubject | undefined
  }
</script>

<script lang="ts">
  import {
    FileExclamationPoint,
    FileQuestionMark,
    FileX,
    Hourglass,
    Info,
    KeyRound,
    LoaderCircle,
    LockKeyhole,
    RotateCw,
    TriangleAlert,
    WifiOff,
  } from "@lucide/svelte"
  import type { Component } from "svelte"

  import {
    Alert,
    AlertAction,
    AlertContent,
    AlertDescription,
    AlertTitle,
  } from "@/components/ui/alert"
  import { Button } from "@/components/ui/button"
  import type { AuthMode } from "@/domain/auth/auth-client"
  import { getAuthContext } from "@/features/auth/auth-context.svelte.ts"
  import ReconnectButton from "@/features/auth/components/reconnect-button.svelte"
  import { useTranslation } from "@/i18n"
  import type { AppErrorKind } from "@/lib/errors"

  import { loadFailureMessage } from "../failure-messages"

  type IconComponent = Component<Record<string, unknown>>

  const icons = {
    forbidden: LockKeyhole,
    protected: LockKeyhole,
    "not-found": FileQuestionMark,
    "rate-limited": Hourglass,
    network: WifiOff,
    "invalid-response": FileX,
    "invalid-data": FileExclamationPoint,
    unknown: TriangleAlert,
  } satisfies Record<
    Exclude<AppErrorKind, "unauthenticated" | "not-implemented">,
    IconComponent
  >

  const titleKeys = {
    roadmaps: {
      panel: "roadmaps.loadFailed",
      alert: "roadmaps.refreshFailed",
    },
    items: {
      panel: "roadmaps.items.loadFailed",
      alert: "roadmaps.items.refreshFailed",
    },
    families: {
      panel: "roadmaps.families.loadFailed",
      alert: "roadmaps.families.refreshFailed",
    },
    members: {
      panel: "members.loadFailed",
      alert: "members.refreshFailed",
    },
    // Only ever an alert, beside the roadmap or roadmap list read (STY-180, STY-170 S4).
    assignments: {
      panel: "roadmaps.assignedLeads.loadFailed",
      alert: "roadmaps.assignedLeads.loadFailed",
    },
    // On Account: a panel until roadmaps are read, then the list's own alert (STY-170 D21).
    assignedRoadmaps: {
      panel: "account.assignedRoadmaps.loadFailed",
      alert: "roadmaps.refreshFailed",
    },
  } as const satisfies Record<LoadSubject, unknown>

  /**
   * Why roadmaps, a roadmap's items, the lists, the members, the assigned leads or the
   * reader's assigned roadmaps couldn't be loaded, in words chosen by the error's kind
   * (ADR-008) and the tab's data source (DEF-046), with the one action that can help:
   * Reconnect after the session expired, Retry when trying again may work, otherwise none.
   */
  const {
    error,
    variant,
    onRetry,
    retrying,
    titleAs,
    subject = "roadmaps",
  }: RoadmapsErrorStateProps = $props()

  const translation = useTranslation()
  // Read lazily when a branch needs the data source, so `not-implemented` renders even
  // without auth context.
  const authClient = getAuthContext()

  function requireAuthMode(): AuthMode {
    if (!authClient) {
      throw new Error("useAuth must be used after provideAuth()")
    }
    return authClient.mode
  }

  const titleElement = $derived(variant === "panel" ? (titleAs ?? "h2") : "div")
</script>

{#if error.kind === "unauthenticated"}
  <Alert variant="warning">
    <KeyRound aria-hidden="true" />
    <AlertContent>
      <AlertTitle as={titleElement}>
        {translation.t("roadmaps.expired.title")}
      </AlertTitle>
      <AlertDescription>
        {#if subject === "members"}
          {translation.t("members.expired")}
        {:else}
          {translation.t(
            requireAuthMode() === "api"
              ? "roadmaps.expired.descriptionApi"
              : "roadmaps.expired.description",
          )}
        {/if}
      </AlertDescription>
    </AlertContent>
    <AlertAction>
      <ReconnectButton size="sm" />
    </AlertAction>
  </Alert>
{:else if error.kind === "not-implemented"}
  <!-- A calm note, announced without interrupting: nothing went wrong. -->
  <Alert variant="info" role="status">
    <Info aria-hidden="true" />
    <AlertContent>
      <AlertTitle as={titleElement}>
        {translation.t("roadmaps.notAvailableTitle")}
      </AlertTitle>
      <AlertDescription>
        {translation.t("errors.not-implemented")}
      </AlertDescription>
    </AlertContent>
  </Alert>
{:else}
  {@const Icon = icons[error.kind]}
  <Alert variant={variant === "alert" ? "warning" : "destructive"}>
    <Icon aria-hidden="true" />
    <AlertContent>
      <AlertTitle as={titleElement}>
        {translation.t(titleKeys[subject][variant])}
      </AlertTitle>
      <AlertDescription>
        {loadFailureMessage(
          translation.t,
          requireAuthMode(),
          subject,
          error.kind,
        )}
      </AlertDescription>
    </AlertContent>
    {#if error.retryable}
      <AlertAction>
        <Button
          variant="secondary"
          size="sm"
          disabled={retrying}
          focusableWhenDisabled
          aria-busy={retrying}
          onclick={onRetry}
        >
          {#if retrying}
            <LoaderCircle
              data-icon="inline-start"
              aria-hidden="true"
              class="animate-spin"
            />
          {:else}
            <RotateCw data-icon="inline-start" aria-hidden="true" />
          {/if}
          {translation.t("common.retry")}
        </Button>
      </AlertAction>
    {/if}
  </Alert>
{/if}
