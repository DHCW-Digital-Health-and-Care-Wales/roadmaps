import { Link, useNavigate } from "@tanstack/react-router"
import { CircleAlertIcon, InfoIcon, LoaderCircleIcon } from "lucide-react"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { textLinkClasses } from "@/components/layout/text-link-classes"
import { Button } from "@/components/ui/button"
import type { SignInProvider } from "@/domain/auth/api-session"
import { apiSessionOf } from "@/domain/auth/auth-client"

import { BackToRoadmaps } from "../components/back-to-roadmaps"
import { GateCard } from "../components/gate-card"
import {
  InvitationEmailMismatch,
  InvitationUnavailable,
  ReopenInvitationLink,
} from "../components/invitation-cards"
import { ProviderButton } from "../components/provider-button"
import { safeReturnPath } from "../return-path"
import type { SignInSearch } from "../route-guards"
import { useApiAuth, useSignInProviders } from "../use-api-auth"
import { useAuth } from "../use-auth"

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
type InvitationEnding = "unavailable" | "emailMismatch" | "reopen"

const refusals: Readonly<Record<string, Refusal>> = {
  not_invited: "notInvited",
  person_disabled: "personDisabled",
  entra_required: "entraRequired",
}

const invitationEndings: Readonly<Record<string, InvitationEnding>> = {
  invitation_unavailable: "unavailable",
  invitation_email_mismatch: "emailMismatch",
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

export interface SignInPageProps {
  search: SignInSearch
}

/**
 * API mode's sign-in (STY-109 Design 2B, D11, D13): a centred card with a button for each
 * provider the API enables (STY-123), a refusal's own card, an invitation's card with no
 * way to sign in (STY-112 D6, D10), or the card with a calm notice for a sign-in that
 * failed or was cancelled. Signing in, or dismissing the notice, clears `?error=` from
 * the URL.
 */
export function SignInPage({ search }: SignInPageProps) {
  const outcome = outcomeOf(search.error)
  switch (outcome?.kind) {
    case "refused":
      return <RefusalCard refusal={outcome.refusal} search={search} />
    case "invitation":
      return <InvitationEndingCard ending={outcome.ending} />
    default:
      return <SignInCard outcome={outcome ?? null} search={search} />
  }
}

/** An invitation's sign-in ended at the callback without redeeming it (STY-112 D10). */
function InvitationEndingCard({ ending }: { ending: InvitationEnding }) {
  switch (ending) {
    case "unavailable":
      return <InvitationUnavailable />
    case "emailMismatch":
      return <InvitationEmailMismatch />
    case "reopen":
      return <ReopenInvitationLink />
  }
}

/**
 * Signs in with a provider, coming back to `returnTo` once validated, after clearing
 * `?error=`.
 */
function useSignIn(search: SignInSearch): (provider: SignInProvider) => void {
  const navigate = useNavigate()
  const { signIn } = useApiAuth()
  return (provider) => {
    if (search.error !== undefined) void clearError(navigate, search)
    void signIn(
      provider,
      search.returnTo === undefined
        ? undefined
        : safeReturnPath(search.returnTo),
    )
  }
}

function clearError(
  navigate: ReturnType<typeof useNavigate>,
  search: SignInSearch,
) {
  return navigate({
    to: "/sign-in",
    search: { returnTo: search.returnTo },
    replace: true,
  })
}

interface SignInCardProps {
  outcome: Extract<SignInOutcome, { kind: "cancelled" | "failed" }> | null
  search: SignInSearch
}

function SignInCard({ outcome, search }: SignInCardProps) {
  const { t } = useTranslation()
  const { state } = useAuth()
  const providers = useSignInProviders()
  const navigate = useNavigate()
  const signIn = useSignIn(search)
  const titleId = useId()
  /** The provider pressed, whose button shows the sign-in under way. */
  const [chosen, setChosen] = useState<SignInProvider>()
  /** Try again was pressed: the notice stays, busy, until the API answers. */
  const [retrying, setRetrying] = useState(false)
  const busy = state.status === "connecting"

  return (
    <GateCard aria-labelledby={titleId}>
      <h1 id={titleId} className="text-heading-l text-pretty">
        {t("signIn.title")}
      </h1>
      <p className="text-pretty">{t("landing.tagline")}</p>
      {outcome && (
        <DismissibleNotice
          role={outcome.kind === "failed" ? "alert" : "note"}
          variant={outcome.kind === "failed" ? "destructive" : "info"}
          Icon={outcome.kind === "failed" ? CircleAlertIcon : InfoIcon}
          title={
            outcome.kind === "failed" ? t("signIn.failed.title") : undefined
          }
          onDismiss={() => {
            void clearError(navigate, search)
          }}
        >
          {outcome.kind === "failed"
            ? t("signIn.failed.description")
            : t("signIn.cancelled")}
        </DismissibleNotice>
      )}
      {(providers.status === "unavailable" ||
        (retrying && providers.status === "loading")) && (
        <ProvidersUnavailable
          retrying={providers.status === "loading"}
          onRetry={() => {
            setRetrying(true)
          }}
        />
      )}
      {providers.status === "loaded" &&
        providers.providers.map(({ id: provider }) => (
          <ProviderButton
            key={provider}
            label={t(`signIn.withProvider.${provider}`)}
            disabled={busy}
            // No button pressed here started the sign-in under way: each shows it.
            busy={busy && (chosen === undefined || provider === chosen)}
            onClick={() => {
              setChosen(provider)
              signIn(provider)
            }}
          />
        ))}
      <p className="text-body-xs text-pretty text-muted-foreground">
        {t("signIn.accessNote")}
      </p>
      <WayBack search={search} />
    </GateCard>
  )
}

interface ProvidersUnavailableProps {
  /** Try again was pressed and the API hasn't answered yet. */
  retrying: boolean
  /** Called as Try again asks the API again. */
  onRetry: () => void
}

/**
 * The API couldn't say which providers it enables, or enables none (STY-123): Try again
 * asks it again. Never the session check's card: whoever is signed in carries on.
 */
function ProvidersUnavailable({
  retrying,
  onRetry,
}: ProvidersUnavailableProps) {
  const { t } = useTranslation()
  const { refreshProviders } = useApiAuth()
  return (
    <DismissibleNotice
      role="alert"
      variant="destructive"
      Icon={CircleAlertIcon}
      title={t("signIn.unavailable.title")}
      action={
        <Button
          variant="secondary"
          size="sm"
          disabled={retrying}
          focusableWhenDisabled
          aria-busy={retrying}
          onClick={() => {
            onRetry()
            void refreshProviders()
          }}
        >
          {retrying && (
            <LoaderCircleIcon
              data-icon="inline-start"
              aria-hidden="true"
              className="animate-spin"
            />
          )}
          {t("common.tryAgain")}
        </Button>
      }
    >
      {t("signIn.unavailable.description")}
    </DismissibleNotice>
  )
}

interface RefusalCardProps {
  refusal: Refusal
  search: SignInSearch
}

/**
 * A refusal's own card (STY-109 D13): what happened and who can help. Only an uninvited
 * person may try another account: Google always asks which (`STY-106` D10), while a
 * disabled person or one who must use Microsoft would only be refused again. With one
 * provider enabled the card offers to try another account with it, and with several a
 * button for each (STY-123); with none known it offers none, and Back to sign in shows
 * why.
 */
function RefusalCard({ refusal, search }: RefusalCardProps) {
  const { t } = useTranslation()
  const providers = useSignInProviders()
  const signIn = useSignIn(search)
  const titleId = useId()
  const offered = providers.status === "loaded" ? providers.providers : []

  return (
    <GateCard aria-labelledby={titleId}>
      {refusal === "notInvited" && (
        <p className="text-body-xs font-bold text-muted-foreground">
          {t("signIn.notInvited.kicker")}
        </p>
      )}
      <h1 id={titleId} className="text-heading-l text-pretty">
        {t(`signIn.${refusal}.title`)}
      </h1>
      <p className="text-pretty">{t(`signIn.${refusal}.description`)}</p>
      {refusal === "notInvited" &&
        offered.map(({ id: provider }) => (
          <ProviderButton
            key={provider}
            label={
              offered.length === 1
                ? t("signIn.tryDifferentAccount")
                : t(`signIn.withProvider.${provider}`)
            }
            busy={false}
            onClick={() => {
              signIn(provider)
            }}
          />
        ))}
      <p>
        <Link
          to="/sign-in"
          search={{ returnTo: search.returnTo }}
          className={textLinkClasses}
        >
          {t("signIn.backToSignIn")}
        </Link>
      </p>
      <WayBack search={search} />
    </GateCard>
  )
}

/**
 * Already signed in, a refusal or failure to read leaves a way back (STY-109 D11): to
 * the person's roadmaps, or their account with no organisation (STY-112 D16).
 */
function WayBack({ search }: { search: SignInSearch }) {
  const { state } = useAuth()
  if (!apiSessionOf(state) || search.error === undefined) return null
  return (
    <p>
      <BackToRoadmaps />
    </p>
  )
}
