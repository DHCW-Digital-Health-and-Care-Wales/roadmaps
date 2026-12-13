import { Link } from "@tanstack/react-router"
import { ArrowLeftIcon } from "lucide-react"
import { useId, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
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
import type { ApiSession, TenantMembership } from "@/domain/auth/api-session"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { ContentText } from "@/features/roadmaps/components/content-text"
import { useChangedRoadmapCountInTab } from "@/features/roadmaps/editing/pending-changes-context"
import {
  useWorkspaceLinks,
  useWorkspaceTenant,
} from "@/features/roadmaps/navigation/workspace-links"
import { formatDateAndTime } from "@/i18n"
import { cn } from "@/lib/utils"

import { MembershipRoadmaps } from "../components/membership-roadmaps"
import { SignInAgainLink } from "../components/sign-in-again-link"
import { useRequestDisconnect } from "../disconnect-request"
import { roleName, roleSummary } from "../role-name"
import { useApiAuth } from "../use-api-auth"
import { useAuth } from "../use-auth"
import { useTenantPermission } from "../use-tenant-permission"
import { LoadingPage } from "./loading-page"

/**
 * The Account page (STY-109, STY-170 Design 2C): who is signed in, their organisation and
 * role, with a Product Lead's assigned roadmaps beside it, over how they sign in beside
 * their sessions, with Sign out everywhere. In a member's workspace, or, with no
 * organisation, in the header-only shell.
 */
export function AccountPage() {
  const { state } = useAuth()
  // An expired session's page keeps its open work (ADR-018 Option 15), but the account's
  // details wait for the person to sign in again.
  if (state.status === "expired") return <AccountExpired />
  const session = heldApiSessionOf(state)
  return session ? <AccountDetails session={session} /> : <LoadingPage />
}

/** The Account page once the session has ended: sign in again to see it. */
function AccountExpired() {
  const { t } = useTranslation()
  const titleId = useId()
  return (
    <section
      aria-labelledby={titleId}
      className="flex max-w-2xl flex-col items-start gap-4"
    >
      <h1 id={titleId} className="text-heading-xl">
        {t("account.title")}
      </h1>
      <p className="text-pretty">{t("account.expired")}</p>
      <SignInAgainLink />
    </section>
  )
}

function AccountDetails({ session }: { session: ApiSession }) {
  const { t } = useTranslation()
  const tenant = useWorkspaceTenant()
  const links = useWorkspaceLinks()

  return (
    <div
      className={cn(
        "flex w-full flex-col gap-6",
        // Outside a workspace it sits in the header-only shell's centred column.
        !tenant && "mx-auto max-w-130",
      )}
    >
      <p>
        <Link
          {...(tenant ? links.home : { to: "/" })}
          className={cn(textLinkClasses, "inline-flex items-center gap-1")}
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
          {t(tenant ? "account.backToRoadmaps" : "account.back")}
        </Link>
      </p>
      <h1 className="text-heading-xl">{t("account.title")}</h1>
      <div className={cn("grid gap-6", tenant && "md:grid-cols-2")}>
        <AccountCard
          label={t("account.profile")}
          className={cn(tenant && "md:col-span-2")}
        >
          <h2 className="text-heading-m wrap-anywhere">
            {session.displayName}
          </h2>
          {tenant ? (
            <Membership membership={tenant} />
          ) : (
            <p className="text-pretty">{t("account.noOrganisation")}</p>
          )}
        </AccountCard>
        <SignInMethods session={session} />
        <Sessions />
      </div>
    </div>
  )
}

interface AccountCardProps {
  label?: string
  labelledBy?: string
  className?: string | undefined
  children: ReactNode
}

/** One of the page's DHCW section cards. */
function AccountCard({
  label,
  labelledBy,
  className,
  children,
}: AccountCardProps) {
  return (
    <section
      aria-label={label}
      aria-labelledby={labelledBy}
      className={cn(
        "flex flex-col gap-3 border bg-card p-6 text-card-foreground shadow-card-bar",
        className,
      )}
    >
      {children}
    </section>
  )
}

/**
 * The organisation and the person's role in it, in plain words where it is a shipped one,
 * with the roadmaps assigned to them there beside it, for a Product Lead (STY-170 D9).
 */
function Membership({ membership }: { membership: TenantMembership }) {
  const { t } = useTranslation()
  const summary = roleSummary(membership.role, t)
  const edits = useTenantPermission(membership.tenantSlug, "roadmaps:edit")
  const editsAny = useTenantPermission(
    membership.tenantSlug,
    "roadmaps:edit-any",
  )
  // To a member who may edit the roadmaps assigned to them but not every roadmap, a
  // Product Lead (D6); one column to anyone else (D15).
  const leadsAssigned = edits && !editsAny
  return (
    <div className={cn("grid gap-6", leadsAssigned && "md:grid-cols-2")}>
      <div className="flex flex-col gap-3">
        <p>
          <ContentText value={membership.name} />
        </p>
        <dl className="flex flex-col gap-1">
          <dt className="text-body-xs font-bold text-muted-foreground">
            {t("account.role")}
          </dt>
          <dd className="text-body font-bold">
            {roleName(membership.role, t)}
          </dd>
          {summary && (
            <dd className="text-body-xs text-pretty text-muted-foreground">
              {summary}
            </dd>
          )}
        </dl>
      </div>
      {leadsAssigned && (
        <MembershipRoadmaps
          membership={membership}
          className="md:border-l md:pl-6"
        />
      )}
    </div>
  )
}

/** Each sign-in identity, with its own email (ADR-018 _Who a person is_). */
function SignInMethods({ session }: { session: ApiSession }) {
  const { t } = useTranslation()
  const titleId = useId()
  return (
    <AccountCard labelledBy={titleId}>
      <h2 id={titleId} className="text-heading-m">
        {t("account.signInMethods")}
      </h2>
      <ul className="flex flex-col gap-3">
        {session.identities.map((identity) => (
          <li key={identity.id} className="flex flex-col gap-0.5">
            <span className="font-bold">
              {t(`account.providers.${identity.provider}`)}
            </span>
            <span className="wrap-anywhere">{identity.email}</span>
            <span className="text-body-xs text-muted-foreground">
              {identity.lastSignInAt === null
                ? t("account.neverSignedIn")
                : t(
                    "account.lastSignedIn",
                    formatDateAndTime(identity.lastSignInAt, t),
                  )}
            </span>
          </li>
        ))}
      </ul>
    </AccountCard>
  )
}

/**
 * The session's limits, Sign out (which asks first while changes are pending) and Sign
 * out everywhere, calm on the page and red only in its question (STY-109 D19).
 */
function Sessions() {
  const { t } = useTranslation()
  const signOut = useRequestDisconnect()
  const [asking, setAsking] = useState(false)
  const titleId = useId()
  return (
    <AccountCard labelledBy={titleId}>
      <h2 id={titleId} className="text-heading-m">
        {t("account.sessions")}
      </h2>
      <p className="text-pretty">{t("account.sessionLimits")}</p>
      <p className="text-pretty">{t("account.signOutEverywhereHint")}</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button variant="secondary" onClick={signOut}>
          {t("auth.api.signOut")}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            setAsking(true)
          }}
        >
          {t("auth.api.signOutEverywhere")}
        </Button>
      </div>
      <SignOutEverywhereQuestion
        open={asking}
        onClose={() => {
          setAsking(false)
        }}
      />
    </AccountCard>
  )
}

interface SignOutEverywhereQuestionProps {
  open: boolean
  onClose: () => void
}

/**
 * "Sign out everywhere?" (STY-109 D10): what it ends, and, while changes are pending in
 * this tab, that they go too, once the sign-out is confirmed.
 */
function SignOutEverywhereQuestion({
  open,
  onClose,
}: SignOutEverywhereQuestionProps) {
  const { t } = useTranslation()
  const { signOutAll } = useApiAuth()
  // Every tenant's, as signing out discards them all (STY-129 S3).
  const count = useChangedRoadmapCountInTab()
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
            {t("account.signOutEverywhereQuestion.title")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("account.signOutEverywhereQuestion.description")}
            {count > 0 &&
              ` ${t("account.signOutEverywhereQuestion.discards", { count })}`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            variant="destructive"
            onClick={() => {
              onClose()
              void signOutAll()
            }}
          >
            {t("auth.api.signOutEverywhere")}
          </Button>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
