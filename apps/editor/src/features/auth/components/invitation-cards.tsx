import { Link } from "@tanstack/react-router"
import {
  CircleAlertIcon,
  LoaderCircleIcon,
  MailXIcon,
  UserXIcon,
  type LucideIcon,
} from "lucide-react"
import { useId, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { InsetText } from "@/components/layout/inset-text"
import { textLinkClasses } from "@/components/layout/text-link-classes"
import { Button } from "@/components/ui/button"
import { apiSessionOf } from "@/domain/auth/auth-client"

import { useAuth } from "../use-auth"
import { BackToRoadmaps } from "./back-to-roadmaps"
import { GateCard } from "./gate-card"

/**
 * The cards an invitation ends on when it can't be previewed or accepted (STY-112 Design
 * 2B, D6, D10, D11), on its own page and on sign-in after the API's callback. None names
 * the invited address, the token or a code.
 */

interface InvitationCardProps {
  title: string
  /** A calm icon beside the title (Design 2B), or none. */
  Icon?: LucideIcon | undefined
  children: ReactNode
}

/** A gate card titled by an `h1`, with an icon beside it when one is given. */
function InvitationCard({ title, Icon, children }: InvitationCardProps) {
  const titleId = useId()
  return (
    <GateCard aria-labelledby={titleId}>
      <h1
        id={titleId}
        className="flex items-start gap-2 text-heading-l text-pretty"
      >
        {Icon && <Icon aria-hidden="true" className="mt-1 size-6 shrink-0" />}
        {title}
      </h1>
      {children}
    </GateCard>
  )
}

/**
 * Where to go next: for someone signed in, their roadmaps or account (STY-112 D11, D16);
 * for anyone else, back to sign in, unless `toSignIn` is false.
 */
function WayOut({ toSignIn = true }: { toSignIn?: boolean }) {
  const { t } = useTranslation()
  const signedIn = apiSessionOf(useAuth().state) !== null
  if (signedIn) {
    return (
      <p>
        <BackToRoadmaps />
      </p>
    )
  }
  if (!toSignIn) return null
  return (
    <p>
      <Link to="/sign-in" className={textLinkClasses}>
        {t("signIn.backToSignIn")}
      </Link>
    </p>
  )
}

/** `2S1`: the link is no valid pending invitation's, or its provider isn't enabled. */
export function InvitationUnavailable() {
  const { t } = useTranslation()
  return (
    <InvitationCard title={t("invitation.unavailable.title")} Icon={MailXIcon}>
      <p className="text-pretty">{t("invitation.unavailable.description")}</p>
      <WayOut />
    </InvitationCard>
  )
}

/**
 * `2S2`: the callback found another verified email. The token is gone from the tab, so
 * the way to accept is the original link again; no sign-in is offered, which would only
 * end on "You haven't been invited" (STY-112 D6).
 */
export function InvitationEmailMismatch() {
  const { t } = useTranslation()
  const stepsId = useId()
  return (
    <InvitationCard
      title={t("invitation.emailMismatch.title")}
      Icon={UserXIcon}
    >
      <InsetText tone="info" className="flex flex-col gap-2 py-3 text-body-xs">
        <p id={stepsId} className="font-bold">
          {t("invitation.emailMismatch.stepsTitle")}
        </p>
        <ol aria-labelledby={stepsId} className="list-decimal pl-5">
          <li>{t("invitation.emailMismatch.openLink")}</li>
          <li>{t("invitation.emailMismatch.signInInvited")}</li>
        </ol>
      </InsetText>
      <WayOut toSignIn={false} />
    </InvitationCard>
  )
}

/**
 * The page has no token to show (a refresh, a direct visit, a Back from the provider), or
 * a redeeming sign-in didn't finish (STY-112 D10, D11): the link itself still works.
 */
export function ReopenInvitationLink() {
  const { t } = useTranslation()
  return (
    <InvitationCard title={t("invitation.reopen.title")}>
      <p className="text-pretty">{t("invitation.reopen.description")}</p>
      <WayOut />
    </InvitationCard>
  )
}

export interface InvitationLookupFailedProps {
  /** Try again was pressed and the API hasn't answered yet. */
  retrying: boolean
  /** Asks again for the invitation and the providers. */
  onRetry: () => void
}

/** `2S3`: the invitation, or the providers beside it, couldn't be read; the token stays. */
export function InvitationLookupFailed({
  retrying,
  onRetry,
}: InvitationLookupFailedProps) {
  const { t } = useTranslation()
  return (
    <InvitationCard
      title={t("invitation.lookupFailed.title")}
      Icon={CircleAlertIcon}
    >
      <p className="text-pretty">{t("invitation.lookupFailed.description")}</p>
      <Button
        className="w-full"
        disabled={retrying}
        focusableWhenDisabled
        aria-busy={retrying}
        onClick={onRetry}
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
      <WayOut />
    </InvitationCard>
  )
}
