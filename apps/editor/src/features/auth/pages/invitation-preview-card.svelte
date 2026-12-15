<script lang="ts" module>
  import type { SignInProvider } from "@/domain/auth/api-session"
  import type { InvitationPreview } from "@/domain/auth/invitation"

  import type { InvitationTokenStore } from "../invitation-token"

  export interface InvitationPreviewCardProps {
    invitation: InvitationPreview
    provider: SignInProvider
    tokens: InvitationTokenStore
  }
</script>

<script lang="ts">
  import { CircleAlert, TriangleAlert } from "@lucide/svelte"
  import { onDestroy, type Snippet } from "svelte"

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
  import { Badge } from "@/components/ui/badge"
  import { Button } from "@/components/ui/button"
  import { apiSessionOf } from "@/domain/auth/auth-client"
  import ContentText from "@/features/roadmaps/components/content-text.svelte"
  import { useHeldState } from "@/features/roadmaps/editing/held-state-context.svelte.ts"
  import { useChangedRoadmapCountInTab } from "@/features/roadmaps/editing/pending-changes-context.svelte.ts"
  import { formatDateAndTime, useTranslation } from "@/i18n"

  import BackToRoadmaps from "../components/back-to-roadmaps.svelte"
  import GateCard from "../components/gate-card.svelte"
  import ProviderButton from "../components/provider-button.svelte"
  import { safeReturnPath } from "../return-path"
  import { roleName, roleSummary } from "../role-name"
  import { useApiAuth } from "../use-api-auth.svelte.ts"
  import { useAuth } from "../use-auth.svelte.ts"

  /**
   * The invitation's preview (STY-112 Design 1B, D5–D7, D12–D14): who is already signed in
   * in this browser, if anyone, then what is offered and Accept and sign in. Accepting
   * leaves the session as it is until the provider's callback; with unpublished changes in
   * the tab it asks first, and lets them go only as the tab leaves.
   */
  const { invitation, provider, tokens }: InvitationPreviewCardProps = $props()

  const translation = useTranslation()
  const auth = useAuth()
  const apiAuth = useApiAuth()
  const heldState = useHeldState()
  const changed = useChangedRoadmapCountInTab()
  const titleId = $props.id()

  let accepting = $state(false)
  let failed = $state(false)
  let asking = $state(false)
  /** The attempt under way, let go of as the page is: its answer then changes nothing. */
  let attempt: AbortController | null = null

  const session = $derived(apiSessionOf(auth.state))
  const summary = $derived(roleSummary(invitation.role, translation.t))

  onDestroy(() => {
    attempt?.abort()
  })

  // A page the back-forward cache restores after leaving for the provider is still busy.
  $effect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) accepting = false
    }
    window.addEventListener("pageshow", restored)
    return () => {
      window.removeEventListener("pageshow", restored)
    }
  })

  function accept(discardChanges: boolean): void {
    const token = tokens.read()
    if (token === null) return
    failed = false
    accepting = true
    attempt = new AbortController()
    const { signal } = attempt
    apiAuth
      .redeemInvitation({
        provider,
        token,
        returnPath: safeReturnPath(
          `/${encodeURIComponent(invitation.tenant.slug)}/`,
        ),
        beforeLeave: discardChanges
          ? () => {
              heldState.discard("sign-out")
            }
          : undefined,
        signal,
      })
      .then(
        (outcome) => {
          if (!signal.aborted && outcome === "unavailable") tokens.spend()
        },
        () => {
          if (signal.aborted) return
          accepting = false
          failed = true
        },
      )
  }
</script>

{#snippet summaryRow(label: string, value: Snippet)}
  <div
    class="flex flex-col gap-1 border-t py-3 sm:grid sm:grid-cols-3 sm:gap-4"
  >
    <dt class="text-body-xs font-bold text-muted-foreground sm:pt-0.5">
      {label}
    </dt>
    <dd class="sm:col-span-2">{@render value()}</dd>
  </div>
{/snippet}

{#snippet organisationValue()}
  <span class="font-bold">
    <ContentText value={invitation.tenant.name} />
  </span>
{/snippet}

{#snippet invitedByValue()}
  <span class="wrap-anywhere">{invitation.invitedBy}</span>
{/snippet}

{#snippet roleValue()}
  <span class="flex flex-col items-start gap-1">
    <Badge variant="info">{roleName(invitation.role, translation.t)}</Badge>
    {#if summary}
      <span class="text-body-xs text-pretty text-muted-foreground">
        {summary}
      </span>
    {/if}
  </span>
{/snippet}

{#snippet expiresValue()}
  {formatDateAndTime(invitation.expiresAt, translation.t).date}
{/snippet}

<GateCard aria-labelledby={titleId}>
  {#if session}
    <DismissibleNotice
      role="note"
      variant="warning"
      Icon={TriangleAlert}
      title={translation.t("invitation.signedIn.title", {
        name: session.displayName,
      })}
    >
      {translation.t("invitation.signedIn.description")}
      <BackToRoadmaps />
    </DismissibleNotice>
  {/if}
  <h1 id={titleId} class="text-heading-l text-pretty">
    {translation.t("invitation.title")}
  </h1>
  <dl class="border-b">
    {@render summaryRow(
      translation.t("invitation.organisation"),
      organisationValue,
    )}
    {#if invitation.invitedBy !== null}
      {@render summaryRow(
        translation.t("invitation.invitedBy"),
        invitedByValue,
      )}
    {/if}
    {@render summaryRow(translation.t("invitation.role"), roleValue)}
    {@render summaryRow(translation.t("invitation.expires"), expiresValue)}
  </dl>
  {#if failed}
    <DismissibleNotice
      role="alert"
      variant="destructive"
      Icon={CircleAlert}
      title={translation.t("invitation.acceptFailed.title")}
      onDismiss={() => {
        failed = false
      }}
    >
      {translation.t("invitation.acceptFailed.description")}
    </DismissibleNotice>
  {/if}
  <ProviderButton
    label={translation.t(`invitation.acceptWith.${provider}`)}
    disabled={accepting}
    busy={accepting}
    onclick={() => {
      if (changed.current > 0) asking = true
      else accept(false)
    }}
  />
  <p class="text-body-xs text-pretty text-muted-foreground">
    {translation.t("invitation.emailHint")}
  </p>
  <AlertDialog
    open={asking}
    onOpenChange={(next: boolean) => {
      if (!next) asking = false
    }}
  >
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>
          {translation.t("invitation.discardQuestion.title")}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {translation.t("invitation.discardQuestion.description")}
          {translation.t("invitation.discardQuestion.discards", {
            count: changed.current,
          })}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <Button
          variant="destructive"
          onclick={() => {
            asking = false
            accept(true)
          }}
        >
          {translation.t("invitation.discardQuestion.confirm")}
        </Button>
        <AlertDialogCancel>{translation.t("common.cancel")}</AlertDialogCancel>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</GateCard>
