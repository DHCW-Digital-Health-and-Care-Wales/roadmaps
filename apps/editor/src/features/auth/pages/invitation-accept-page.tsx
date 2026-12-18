import { useQuery } from "@tanstack/react-query"
import { CircleAlertIcon, TriangleAlertIcon } from "lucide-react"
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import { useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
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
import type { SignInProvider } from "@/domain/auth/api-session"
import { apiSessionOf } from "@/domain/auth/auth-client"
import type { InvitationPreview } from "@/domain/auth/invitation"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { useHeldState } from "@/features/roadmaps/editing/held-state-context"
import { useUnsyncedRoadmapCountInTab } from "@/features/roadmaps/editing/use-scratch-sync"
import { formatDateAndTime } from "@/i18n"
import { AppError, isAppError } from "@/lib/errors"
import { useShownWhileOpen } from "@/lib/use-shown-while-open"

import { BackToRoadmaps } from "../components/back-to-roadmaps"
import { GateCard } from "../components/gate-card"
import {
  InvitationLookupFailed,
  InvitationUnavailable,
  ReopenInvitationLink,
} from "../components/invitation-cards"
import { ProviderButton } from "../components/provider-button"
import type { InvitationTokenStore } from "../invitation-token"
import { safeReturnPath } from "../return-path"
import { roleName, roleSummary } from "../role-name"
import { useApiAuth, useSignInProviders } from "../use-api-auth"
import { useAuth } from "../use-auth"
import { Waiting } from "./loading-page"

export interface InvitationAcceptPageProps {
  /** The token taken from the invitation link, in memory alone (STY-112 D15). */
  tokens: InvitationTokenStore
}

/**
 * An invitation link's page (STY-112 S1–S3): what the invitation offers, with Accept
 * and sign in, or why it can't be used. Opening it redeems nothing (ADR-018 §Getting in).
 * Each link taken starts afresh, so a second pasted over the first is looked up anew.
 */
export function InvitationAcceptPage({ tokens }: InvitationAcceptPageProps) {
  const snapshot = useSyncExternalStore(tokens.subscribe, tokens.getSnapshot)
  switch (snapshot.status) {
    case "absent":
      return <ReopenInvitationLink />
    case "spent":
      return <InvitationUnavailable />
    case "held":
      return (
        <HeldInvitation key={snapshot.seq} seq={snapshot.seq} tokens={tokens} />
      )
  }
}

interface HeldInvitationProps {
  seq: number
  tokens: InvitationTokenStore
}

/**
 * Looks the held token up, beside the providers the API enables (STY-112 D11, D15): its
 * key is the store's sequence, never the token, which only the query's function reads,
 * and nothing is kept once the page lets go of it.
 */
function HeldInvitation({ seq, tokens }: HeldInvitationProps) {
  const { t } = useTranslation()
  const { lookupInvitation, refreshProviders } = useApiAuth()
  const providers = useSignInProviders()
  const lookup = useQuery({
    queryKey: ["invitation-lookup", seq],
    queryFn: ({ signal }) => {
      const token = tokens.read()
      // Spent or let go of meanwhile: nothing is left to look up.
      if (token === null) return Promise.reject(new AppError("not-found"))
      return lookupInvitation(token, { signal })
    },
    gcTime: 0,
    // An invitation's preview changes only by being used, which accepting finds out.
    staleTime: Number.POSITIVE_INFINITY,
  })
  /** Try again was pressed: its card stays, busy, until both answer. */
  const [retrying, setRetrying] = useState(false)
  const retry = () => {
    setRetrying(true)
    void refreshProviders()
    void lookup.refetch()
  }
  const answering = lookup.isFetching || providers.status === "loading"

  if (lookup.isError) {
    return isAppError(lookup.error) && lookup.error.kind === "not-found" ? (
      <InvitationUnavailable />
    ) : (
      <InvitationLookupFailed retrying={answering} onRetry={retry} />
    )
  }
  if (providers.status === "unavailable" || (retrying && answering)) {
    return <InvitationLookupFailed retrying={answering} onRetry={retry} />
  }
  if (lookup.isPending || providers.status === "loading") {
    return <Waiting label={t("invitation.checking")} />
  }
  const enabled = providers.providers.find(
    ({ id }) => id === lookup.data.provider,
  )
  return enabled ? (
    <InvitationPreviewCard
      invitation={lookup.data}
      provider={enabled.id}
      tokens={tokens}
    />
  ) : (
    <InvitationUnavailable />
  )
}

interface InvitationPreviewCardProps {
  invitation: InvitationPreview
  provider: SignInProvider
  tokens: InvitationTokenStore
}

/**
 * The invitation's preview (STY-112 Design 1B, D5–D7, D12–D14): who is already signed in
 * in this browser, if anyone, then what is offered and Accept and sign in. Accepting
 * leaves the session as it is until the provider's callback; with unsynced local edits
 * in the tab it asks first, and lets them go only as the tab leaves (STY-198 S2).
 */
function InvitationPreviewCard({
  invitation,
  provider,
  tokens,
}: InvitationPreviewCardProps) {
  const { t } = useTranslation()
  const { state } = useAuth()
  const { redeemInvitation } = useApiAuth()
  const heldState = useHeldState()
  const unsynced = useUnsyncedRoadmapCountInTab()
  const session = apiSessionOf(state)
  const titleId = useId()
  const [accepting, setAccepting] = useState(false)
  const [failed, setFailed] = useState(false)
  const [asking, setAsking] = useState(false)
  /** The attempt under way, let go of as the page is: its answer then changes nothing. */
  const attemptRef = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      attemptRef.current?.abort()
    },
    [],
  )

  // A page the back-forward cache restores after leaving for the provider is still busy.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setAccepting(false)
    }
    window.addEventListener("pageshow", restored)
    return () => {
      window.removeEventListener("pageshow", restored)
    }
  }, [])

  const accept = (discardChanges: boolean) => {
    const token = tokens.read()
    if (token === null) return
    setFailed(false)
    setAccepting(true)
    const { signal } = (attemptRef.current = new AbortController())
    redeemInvitation({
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
    }).then(
      (outcome) => {
        if (!signal.aborted && outcome === "unavailable") tokens.spend()
      },
      () => {
        if (signal.aborted) return
        setAccepting(false)
        setFailed(true)
      },
    )
  }

  return (
    <GateCard aria-labelledby={titleId}>
      {session && (
        <DismissibleNotice
          role="note"
          variant="warning"
          Icon={TriangleAlertIcon}
          title={t("invitation.signedIn.title", { name: session.displayName })}
        >
          {t("invitation.signedIn.description")} <BackToRoadmaps />
        </DismissibleNotice>
      )}
      <h1 id={titleId} className="text-heading-l text-pretty">
        {t("invitation.title")}
      </h1>
      <InvitationSummary invitation={invitation} />
      {failed && (
        <DismissibleNotice
          role="alert"
          variant="destructive"
          Icon={CircleAlertIcon}
          title={t("invitation.acceptFailed.title")}
          onDismiss={() => {
            setFailed(false)
          }}
        >
          {t("invitation.acceptFailed.description")}
        </DismissibleNotice>
      )}
      <ProviderButton
        label={t(`invitation.acceptWith.${provider}`)}
        disabled={accepting}
        busy={accepting}
        onClick={() => {
          if (unsynced > 0) setAsking(true)
          else accept(false)
        }}
      />
      <p className="text-body-xs text-pretty text-muted-foreground">
        {t("invitation.emailHint")}
      </p>
      <DiscardQuestion
        open={asking}
        count={unsynced}
        onClose={() => {
          setAsking(false)
        }}
        onSettled={() => {
          setAsking(false)
          accept(false)
        }}
        onDiscard={() => {
          setAsking(false)
          accept(true)
        }}
      />
    </GateCard>
  )
}

/** What the invitation offers, as DHCW's summary list (STY-112 Design 1B). */
function InvitationSummary({ invitation }: { invitation: InvitationPreview }) {
  const { t } = useTranslation()
  const summary = roleSummary(invitation.role, t)
  return (
    <dl className="border-b">
      <SummaryRow label={t("invitation.organisation")}>
        <span className="font-bold">
          <ContentText value={invitation.tenant.name} />
        </span>
      </SummaryRow>
      {invitation.invitedBy !== null && (
        <SummaryRow label={t("invitation.invitedBy")}>
          <span className="wrap-anywhere">{invitation.invitedBy}</span>
        </SummaryRow>
      )}
      <SummaryRow label={t("invitation.role")}>
        <span className="flex flex-col items-start gap-1">
          <Badge variant="info">{roleName(invitation.role, t)}</Badge>
          {summary && (
            <span className="text-body-xs text-pretty text-muted-foreground">
              {summary}
            </span>
          )}
        </span>
      </SummaryRow>
      <SummaryRow label={t("invitation.expires")}>
        {formatDateAndTime(invitation.expiresAt, t).date}
      </SummaryRow>
    </dl>
  )
}

function SummaryRow({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1 border-t py-3 sm:grid sm:grid-cols-3 sm:gap-4">
      <dt className="text-body-xs font-bold text-muted-foreground sm:pt-0.5">
        {label}
      </dt>
      <dd className="sm:col-span-2">{children}</dd>
    </div>
  )
}

interface DiscardQuestionProps {
  open: boolean
  /** Roadmaps with unsynced local edits in the tab, every tenant's (STY-198 S2). */
  count: number
  onClose: () => void
  /** All unsynced edits finished syncing while the dialog was open (STY-198 S2). */
  onSettled: () => void
  onDiscard: () => void
}

/**
 * "Discard unsynced edits?" (STY-112 D12, STY-198 S2): accepting signs in again, so
 * unsynced local edits in this tab can't be kept, while edits saved privately stay safe
 * on the server. If the last in-flight edit finishes syncing while open, proceeds cleanly
 * as `DisconnectQuestion` does.
 */
function DiscardQuestion({
  open,
  count,
  onClose,
  onSettled,
  onDiscard,
}: DiscardQuestionProps) {
  const { t } = useTranslation()
  const shownCount = useShownWhileOpen(open && count > 0, count)
  const nothingToDiscard = open && count === 0
  useEffect(() => {
    if (nothingToDiscard) onSettled()
  }, [nothingToDiscard, onSettled])
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("invitation.discardQuestion.title")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("invitation.discardQuestion.description")}{" "}
            {t("invitation.discardQuestion.discards", { count: shownCount })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="destructive" onClick={onDiscard}>
            {t("invitation.discardQuestion.confirm")}
          </Button>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
