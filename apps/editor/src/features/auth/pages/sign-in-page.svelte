<script lang="ts" module>
  import type { SignInSearch } from "../route-guards"

  export interface SignInPageProps {
    /** Optional override (e.g. from route `data`); defaults to parsing `page.url`. */
    search?: SignInSearch | undefined
  }
</script>

<script lang="ts">
  import { CircleAlert, Info, LoaderCircle } from "@lucide/svelte"

  import { goto } from "$app/navigation"
  import { resolve } from "$app/paths"
  import { page } from "$app/state"
  import DismissibleNotice from "@/components/layout/dismissible-notice.svelte"
  import { textLinkClasses } from "@/components/layout/text-link-classes"
  import { Button } from "@/components/ui/button"
  import type { SignInProvider } from "@/domain/auth/api-session"
  import { apiSessionOf } from "@/domain/auth/auth-client"
  import { useTranslation } from "@/i18n"
  import { parseHashRouteUrl } from "@/lib/hash-route-url"
  import { withSearch } from "@/lib/resolve-route"

  import BackToRoadmaps from "../components/back-to-roadmaps.svelte"
  import GateCard from "../components/gate-card.svelte"
  import InvitationCards from "../components/invitation-cards.svelte"
  import ProviderButton from "../components/provider-button.svelte"
  import { safeReturnPath } from "../return-path"
  import { validateSignInSearch } from "../route-guards"
  import { useApiAuth, useSignInProviders } from "../use-api-auth.svelte.ts"
  import { useAuth } from "../use-auth.svelte.ts"

  /**
   * What the API's `?error=` says, from a closed lookup (STY-109 D13, STY-112 D8, D10): a
   * refusal with a page of its own, an invitation's sign-in that ended without redeeming
   * it, a sign-in the person cancelled, or, for anything else (an unknown value never
   * echoed), a sign-in that failed.
   */
  type SignInOutcome =
    | { readonly kind: "refused"; readonly refusal: Refusal }
    | { readonly kind: "invitation"; readonly ending: InvitationEnding }
    | { readonly kind: "cancelled" }
    | { readonly kind: "failed" }

  type Refusal = "notInvited" | "personDisabled" | "entraRequired"

  /**
   * How a redeeming sign-in ended at the callback: the invitation unusable, another verified
   * email, or a sign-in cancelled or failed, after which the link must be opened again.
   */
  type InvitationEnding = "unavailable" | "email-mismatch" | "reopen"

  const refusals: Readonly<Record<string, Refusal>> = {
    not_invited: "notInvited",
    person_disabled: "personDisabled",
    entra_required: "entraRequired",
  }

  const invitationEndings: Readonly<Record<string, InvitationEnding>> = {
    invitation_unavailable: "unavailable",
    invitation_email_mismatch: "email-mismatch",
    invitation_sign_in_cancelled: "reopen",
    invitation_sign_in_failed: "reopen",
  }

  function outcomeOf(error: string | undefined): SignInOutcome | null {
    if (error === undefined) return null
    if (error === "sign_in_cancelled") return { kind: "cancelled" }
    const refusal = Object.hasOwn(refusals, error) ? refusals[error] : undefined
    if (refusal) return { kind: "refused", refusal }
    const ending = Object.hasOwn(invitationEndings, error)
      ? invitationEndings[error]
      : undefined
    return ending ? { kind: "invitation", ending } : { kind: "failed" }
  }

  /**
   * API mode's sign-in (STY-109 Design 2B, D11, D13): a centred card with a button for each
   * provider the API enables (STY-123), a refusal's own card, an invitation's card with no
   * way to sign in (STY-112 D6, D10), or the card with a calm notice for a sign-in that
   * failed or was cancelled. Signing in, or dismissing the notice, clears `?error=` from
   * the URL.
   */
  const { search: providedSearch }: SignInPageProps = $props()

  const translation = useTranslation()
  const auth = useAuth()
  const apiAuth = useApiAuth()
  const providers = useSignInProviders()
  const titleId = $props.id()

  const search = $derived(
    providedSearch ??
      validateSignInSearch(parseHashRouteUrl(page.url).searchParams),
  )
  const outcome = $derived(outcomeOf(search.error))
  const busy = $derived(auth.state.status === "connecting")
  const showWayBack = $derived(
    apiSessionOf(auth.state) !== null && search.error !== undefined,
  )
  const offered = $derived(
    providers.current.status === "loaded" ? providers.current.providers : [],
  )

  const SIGN_IN_PATH = resolve("/(gate)/sign-in")
  const signInHref = $derived(
    withSearch(SIGN_IN_PATH, { returnTo: search.returnTo }),
  )

  /** The provider pressed, whose button shows the sign-in under way. */
  let chosen = $state<SignInProvider | undefined>(undefined)
  /** Try again was pressed: the notice stays, busy, until the API answers. */
  let retrying = $state(false)

  function clearError(): Promise<void> {
    return goto(signInHref, {
      replace: true,
      reset: false,
    })
  }

  function startSignIn(provider: SignInProvider): void {
    if (search.error !== undefined) void clearError()
    void apiAuth.signIn(
      provider,
      search.returnTo === undefined
        ? undefined
        : safeReturnPath(search.returnTo),
    )
  }
</script>

{#snippet wayBack()}
  {#if showWayBack}
    <p>
      <BackToRoadmaps />
    </p>
  {/if}
{/snippet}

{#if outcome?.kind === "refused"}
  {@const refusal = outcome.refusal}
  <!--
    A refusal's own card (STY-109 D13): what happened and who can help. Only an uninvited
    person may try another account.
  -->
  <GateCard aria-labelledby={titleId}>
    {#if refusal === "notInvited"}
      <p class="text-body-xs font-bold text-muted-foreground">
        {translation.t("signIn.notInvited.kicker")}
      </p>
    {/if}
    <h1 id={titleId} class="text-heading-l text-pretty">
      {translation.t(`signIn.${refusal}.title`)}
    </h1>
    <p class="text-pretty">{translation.t(`signIn.${refusal}.description`)}</p>
    {#if refusal === "notInvited"}
      {#each offered as { id: provider } (provider)}
        <ProviderButton
          label={offered.length === 1
            ? translation.t("signIn.tryDifferentAccount")
            : translation.t(`signIn.withProvider.${provider}`)}
          busy={false}
          onclick={() => {
            startSignIn(provider)
          }}
        />
      {/each}
    {/if}
    <p>
      <a href={signInHref} class={textLinkClasses}>
        {translation.t("signIn.backToSignIn")}
      </a>
    </p>
    {@render wayBack()}
  </GateCard>
{:else if outcome?.kind === "invitation"}
  <InvitationCards kind={outcome.ending} />
{:else}
  <GateCard aria-labelledby={titleId}>
    <h1 id={titleId} class="text-heading-l text-pretty">
      {translation.t("signIn.title")}
    </h1>
    <p class="text-pretty">{translation.t("landing.tagline")}</p>
    {#if outcome}
      <DismissibleNotice
        role={outcome.kind === "failed" ? "alert" : "note"}
        variant={outcome.kind === "failed" ? "destructive" : "info"}
        Icon={outcome.kind === "failed" ? CircleAlert : Info}
        title={outcome.kind === "failed"
          ? translation.t("signIn.failed.title")
          : undefined}
        onDismiss={() => {
          void clearError()
        }}
      >
        {outcome.kind === "failed"
          ? translation.t("signIn.failed.description")
          : translation.t("signIn.cancelled")}
      </DismissibleNotice>
    {/if}
    {#if providers.current.status === "unavailable" || (retrying && providers.current.status === "loading")}
      {@const isRetrying = providers.current.status === "loading"}
      <DismissibleNotice
        role="alert"
        variant="destructive"
        Icon={CircleAlert}
        title={translation.t("signIn.unavailable.title")}
      >
        {#snippet action()}
          <Button
            variant="secondary"
            size="sm"
            disabled={isRetrying}
            focusableWhenDisabled
            aria-busy={isRetrying}
            onclick={() => {
              retrying = true
              void apiAuth.refreshProviders()
            }}
          >
            {#if isRetrying}
              <LoaderCircle
                data-icon="inline-start"
                aria-hidden="true"
                class="animate-spin"
              />
            {/if}
            {translation.t("common.tryAgain")}
          </Button>
        {/snippet}
        {translation.t("signIn.unavailable.description")}
      </DismissibleNotice>
    {/if}
    {#if providers.current.status === "loaded"}
      {#each providers.current.providers as { id: provider } (provider)}
        <ProviderButton
          label={translation.t(`signIn.withProvider.${provider}`)}
          disabled={busy}
          busy={busy && (chosen === undefined || provider === chosen)}
          onclick={() => {
            chosen = provider
            startSignIn(provider)
          }}
        />
      {/each}
    {/if}
    <p class="text-body-xs text-pretty text-muted-foreground">
      {translation.t("signIn.accessNote")}
    </p>
    {@render wayBack()}
  </GateCard>
{/if}
