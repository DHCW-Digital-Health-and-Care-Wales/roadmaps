import { Link, useNavigate } from "@tanstack/react-router"
import { CircleAlertIcon, InfoIcon, LoaderCircleIcon } from "lucide-react"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { textLinkClasses } from "@/components/layout/text-link-classes"
import { Button } from "@/components/ui/button"
import type { SignInProvider } from "@/domain/auth/api-session"

import { GateCard } from "../components/gate-card"
import { safeReturnPath } from "../return-path"
import type { SignInSearch } from "../route-guards"
import { useApiAuth, useSignInProviders } from "../use-api-auth"
import { useAuth } from "../use-auth"

/**
 * What the API's `?error=` says, from a closed lookup (STY-109 D13): a refusal with a
 * page of its own, a sign-in the person cancelled, or, for anything else (an unknown
 * value never echoed), a sign-in that failed.
 */
type SignInOutcome =
  | { readonly kind: "refused"; readonly refusal: Refusal }
  | { readonly kind: "cancelled" }
  | { readonly kind: "failed" }

type Refusal = "notInvited" | "personDisabled" | "entraRequired"

const refusals: Readonly<Record<string, Refusal>> = {
  not_invited: "notInvited",
  person_disabled: "personDisabled",
  entra_required: "entraRequired",
}

function outcomeOf(error: string | undefined): SignInOutcome | null {
  if (error === undefined) return null
  if (error === "sign_in_cancelled") return { kind: "cancelled" }
  const refusal = Object.hasOwn(refusals, error) ? refusals[error] : undefined
  return refusal ? { kind: "refused", refusal } : { kind: "failed" }
}

export interface SignInPageProps {
  search: SignInSearch
}

/**
 * API mode's sign-in (STY-109 Design 2B, D11, D13): a centred card with a button for each
 * provider the API enables (STY-123), a refusal's own card, or the card with a calm
 * notice for a sign-in that failed or was cancelled. Signing in, or dismissing the
 * notice, clears `?error=` from the URL.
 */
export function SignInPage({ search }: SignInPageProps) {
  const outcome = outcomeOf(search.error)
  return outcome?.kind === "refused" ? (
    <RefusalCard refusal={outcome.refusal} search={search} />
  ) : (
    <SignInCard outcome={outcome} search={search} />
  )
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
  outcome: Exclude<SignInOutcome, { kind: "refused" }> | null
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
            provider={provider}
            disabled={busy}
            // No button pressed here started the sign-in under way: each shows it.
            busy={busy && (chosen === undefined || provider === chosen)}
            onSignIn={() => {
              setChosen(provider)
              signIn(provider)
            }}
          />
        ))}
      <p className="text-body-xs text-pretty text-muted-foreground">
        {t("signIn.accessNote")}
      </p>
      <BackToRoadmaps search={search} />
    </GateCard>
  )
}

interface ProviderButtonProps {
  provider: SignInProvider
  disabled: boolean
  /** Shows the sign-in under way. */
  busy: boolean
  onSignIn: () => void
}

/** Sign in with one provider. */
function ProviderButton({
  provider,
  disabled,
  busy,
  onSignIn,
}: ProviderButtonProps) {
  const { t } = useTranslation()
  return (
    <Button
      className="w-full"
      disabled={disabled}
      focusableWhenDisabled
      aria-busy={busy}
      onClick={onSignIn}
    >
      {busy && (
        <LoaderCircleIcon
          data-icon="inline-start"
          aria-hidden="true"
          className="animate-spin"
        />
      )}
      {t(`signIn.withProvider.${provider}`)}
    </Button>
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
          <Button
            key={provider}
            className="w-full"
            onClick={() => {
              signIn(provider)
            }}
          >
            {offered.length === 1
              ? t("signIn.tryDifferentAccount")
              : t(`signIn.withProvider.${provider}`)}
          </Button>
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
      <BackToRoadmaps search={search} />
    </GateCard>
  )
}

/** Already signed in, a refusal or failure to read leaves a way back (STY-109 D11). */
function BackToRoadmaps({ search }: { search: SignInSearch }) {
  const { t } = useTranslation()
  const { state } = useAuth()
  if (state.status !== "connected" || search.error === undefined) return null
  return (
    <p>
      <Link to="/" className={textLinkClasses}>
        {t("signIn.backToRoadmaps")}
      </Link>
    </p>
  )
}
