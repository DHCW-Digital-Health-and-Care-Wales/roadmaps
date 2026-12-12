import {
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react"
import type { TFunction } from "i18next"
import type { ReactNode } from "react"
import { Trans, useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import type { AuthMode } from "@/domain/auth/auth-client"
import { cn } from "@/lib/utils"
import type { AlertVariant } from "@/components/ui/alert"
import { ContentText } from "@/features/roadmaps/components/content-text"

import {
  useAuthNoticeValue,
  type AuthNotice as Notice,
} from "../use-auth-notice"
import { useAuth } from "../use-auth"
import { useNoticeDwell } from "../use-notice-dwell"

interface Look {
  readonly variant: AlertVariant
  readonly Icon: LucideIcon
}

const destructive: Look = { variant: "destructive", Icon: CircleAlertIcon }
const warning: Look = { variant: "warning", Icon: TriangleAlertIcon }

/**
 * Each notice's callout: the one place a notice picks its look. Losing the tab's work to
 * another person or a lost organisation is red only when changes went (STY-109 D17).
 */
const looks = {
  failed: () => destructive,
  cancelled: () => ({ variant: "info", Icon: InfoIcon }),
  "renewal-failed": () => warning,
  "sign-out-failed": () => warning,
  "sign-out-all-incomplete": () => warning,
  "person-mismatch": (notice) =>
    notice.changesDiscarded ? destructive : warning,
  "tenant-removed": (notice) =>
    notice.changesDiscarded ? destructive : warning,
  confirmed: () => ({ variant: "success", Icon: CircleCheckIcon }),
} satisfies {
  [Kind in Notice["kind"]]: (notice: Extract<Notice, { kind: Kind }>) => Look
}

/** The look of `notice`: the table's entry is typed per kind, so the lookup is widened. */
function lookOf(notice: Notice): Look {
  return (looks[notice.kind] as (notice: Notice) => Look)(notice)
}

/**
 * Interrupts (`alert`) only with news the user didn't cause and nothing else announces: a
 * failure. A closed popup was the user's own doing, and a disconnect's confirmation is
 * announced by the connection status (visible to no one), so those are notes. Leaving an
 * organisation leaves the connection as it was, so its confirmation is a polite status.
 */
function ariaRoleOf(notice: Notice): "alert" | "status" | "note" {
  if (notice.kind === "confirmed")
    return notice.code === "left" ? "status" : "note"
  return notice.code === "popup-closed" ? "note" : "alert"
}

/**
 * The outcome of connecting, disconnecting (signing out, in API mode) or staying
 * connected, at the top of the page in view, whichever page started it (no toasts: DHCW
 * has none). A failure, or another person's sign-in ending this tab's session, stays until
 * the next attempt, the session's end or a dismissal. A confirmation, of a disconnect or
 * of leaving an organisation (a connect shows itself, STY-056 D3), clears itself after a
 * short dwell, paused while it is hovered or holds focus.
 */
export function AuthNotice({ className }: { className?: string }) {
  const { notice, version, dismiss } = useAuthNoticeValue()
  if (!notice) return null
  // A new state is a new notice: remounting announces a repeated failure again, and gives
  // a confirmation a dwell of its own.
  return (
    <NoticeCallout
      key={version}
      notice={notice}
      onDismiss={dismiss}
      className={className}
    />
  )
}

interface NoticeCalloutProps {
  notice: Notice
  onDismiss: () => void
  className?: string | undefined
}

function NoticeCallout({ notice, onDismiss, className }: NoticeCalloutProps) {
  const { t } = useTranslation()
  const { mode } = useAuth()
  const dwell = useNoticeDwell(notice.kind === "confirmed", onDismiss)

  const { variant, Icon } = lookOf(notice)
  const { title, text } = wordsOf(notice, mode, t)

  return (
    <DismissibleNotice
      role={ariaRoleOf(notice)}
      variant={variant}
      Icon={Icon}
      title={title}
      onDismiss={onDismiss}
      className={cn("mb-6 max-w-2xl", className)}
      {...dwell}
    >
      {notice.kind === "renewal-failed" ? (
        <>
          <p>{text}</p>
          <p>
            {t(
              mode === "api"
                ? "auth.renewal.signInLater"
                : "auth.renewal.reconnectLater",
            )}
          </p>
        </>
      ) : (
        text
      )}
    </DismissibleNotice>
  )
}

/** A notice's title, if it has one, and its text. */
function wordsOf(
  notice: Notice,
  mode: AuthMode,
  t: TFunction,
): { readonly title?: string | undefined; readonly text: ReactNode } {
  switch (notice.kind) {
    case "confirmed":
      return notice.code === "left"
        ? {
            text: (
              <Trans
                i18nKey={
                  notice.changesDiscarded
                    ? "auth.api.leftDiscarded"
                    : "auth.api.left"
                }
                components={{
                  organisation: <ContentText value={notice.organisation} />,
                }}
              />
            ),
          }
        : { text: t(`auth.notifications.${notice.code}`) }
    case "renewal-failed":
      return {
        title: t(
          mode === "api" ? "auth.renewal.failedApi" : "auth.renewal.failed",
        ),
        text: t(`auth.errors.${notice.code}`),
      }
    case "sign-out-failed":
      return {
        title: t("auth.signOutFailed"),
        text: t(`auth.errors.${notice.code}`),
      }
    case "sign-out-all-incomplete":
      return {
        title: t("auth.api.signOutAllIncomplete"),
        text: t(`auth.errors.${notice.code}`),
      }
    case "person-mismatch":
      return notice.changesDiscarded
        ? {
            title: t("auth.api.personMismatchDiscarded.title"),
            text: t("auth.api.personMismatchDiscarded.description"),
          }
        : { text: t(`auth.errors.${notice.code}`) }
    case "tenant-removed":
      return notice.changesDiscarded
        ? {
            title: t("auth.api.tenantRemovedDiscarded.title"),
            text: t("auth.api.tenantRemovedDiscarded.description"),
          }
        : { text: t("auth.api.tenantRemoved") }
    default:
      return { text: t(`auth.errors.${notice.code}`) }
  }
}
