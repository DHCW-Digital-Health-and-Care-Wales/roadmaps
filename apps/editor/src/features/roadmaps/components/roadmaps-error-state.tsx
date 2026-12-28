import {
  FileQuestionIcon,
  FileWarningIcon,
  FileXIcon,
  HourglassIcon,
  InfoIcon,
  KeyRoundIcon,
  LoaderCircleIcon,
  LockKeyholeIcon,
  RotateCwIcon,
  TriangleAlertIcon,
  WifiOffIcon,
  type LucideIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import {
  Alert,
  AlertAction,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ReconnectButton } from "@/features/auth/components/reconnect-button"
import { useAuth } from "@/features/auth/use-auth"
import type { AppError, AppErrorKind } from "@/lib/errors"

import { type LoadSubject, useFailureMessages } from "../failure-messages"

const icons = {
  forbidden: LockKeyholeIcon,
  protected: LockKeyholeIcon,
  "not-found": FileQuestionIcon,
  "rate-limited": HourglassIcon,
  network: WifiOffIcon,
  "invalid-response": FileXIcon,
  "invalid-data": FileWarningIcon,
  unknown: TriangleAlertIcon,
} satisfies Record<
  Exclude<AppErrorKind, "unauthenticated" | "not-implemented">,
  LucideIcon
>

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
  titleAs?: "h1" | "h2" | "h3" | "div" | undefined
  /**
   * What couldn't be read: the roadmap list (the default), one roadmap's items, the
   * roadmaps with the family and category lists, a tenant's members, the assigned leads
   * of a roadmap or of the roadmap list's cards, or the reader's assigned roadmaps.
   */
  subject?: LoadSubject
  /** In place of the subject's own title, where several of a kind are on one page. */
  title?: string | undefined
}

const titleKeys = {
  roadmaps: {
    panel: "roadmaps.loadFailed",
    alert: "roadmaps.refreshFailed",
  },
  items: {
    panel: "roadmaps.items.loadFailed",
    alert: "roadmaps.items.refreshFailed",
  },
  snapshot: {
    panel: "roadmaps.snapshots.loadFailed",
    alert: "roadmaps.snapshots.refreshFailed",
  },
  // Two saved versions: each one's own failure has the title and subject of a snapshot.
  comparison: {
    panel: "roadmaps.snapshots.loadFailed",
    alert: "roadmaps.snapshots.refreshFailed",
  },
  snapshotHistory: {
    panel: "roadmaps.snapshots.history.loadFailed",
    alert: "roadmaps.snapshots.history.refreshFailed",
  },
  snapshotHistoryMore: {
    panel: "roadmaps.snapshots.history.loadOlderFailed",
    alert: "roadmaps.snapshots.history.loadOlderFailed",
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
 * Reconnect after the session expired, Retry when trying again may work, otherwise none. A failure with nothing loaded is a
 * `destructive` notice; an expired session, or any problem above data loaded earlier
 * (which may be out of date), is a `warning`.
 * What the data source doesn't offer yet is no failure: a calm `info` panel, whatever
 * its subject (STY-107 D11).
 */
export function RoadmapsErrorState({
  error,
  variant,
  onRetry,
  retrying,
  titleAs,
  subject = "roadmaps",
  title,
}: RoadmapsErrorStateProps) {
  const { t } = useTranslation()
  const titleElement = variant === "panel" ? (titleAs ?? "h2") : "div"
  if (error.kind === "unauthenticated") {
    return (
      <Alert variant="warning">
        <KeyRoundIcon aria-hidden="true" />
        <AlertContent>
          <AlertTitle as={titleElement}>
            {t("roadmaps.expired.title")}
          </AlertTitle>
          <ExpiredDescription subject={subject} />
        </AlertContent>
        <AlertAction>
          <ReconnectButton size="sm" />
        </AlertAction>
      </Alert>
    )
  }

  if (error.kind === "not-implemented") {
    return (
      // A calm note, announced without interrupting: nothing went wrong.
      <Alert variant="info" role="status">
        <InfoIcon aria-hidden="true" />
        <AlertContent>
          <AlertTitle as={titleElement}>
            {t("roadmaps.notAvailableTitle")}
          </AlertTitle>
          <AlertDescription>{t("errors.not-implemented")}</AlertDescription>
        </AlertContent>
      </Alert>
    )
  }

  const Icon = icons[error.kind]
  return (
    <Alert variant={variant === "alert" ? "warning" : "destructive"}>
      <Icon aria-hidden="true" />
      <AlertContent>
        <AlertTitle as={titleElement}>
          {title ?? t(titleKeys[subject][variant])}
        </AlertTitle>
        <LoadFailureDescription kind={error.kind} subject={subject} />
      </AlertContent>
      {error.retryable && (
        <AlertAction>
          <Button
            variant="secondary"
            size="sm"
            disabled={retrying}
            focusableWhenDisabled
            aria-busy={retrying}
            onClick={onRetry}
          >
            {retrying ? (
              <LoaderCircleIcon
                data-icon="inline-start"
                aria-hidden="true"
                className="animate-spin"
              />
            ) : (
              <RotateCwIcon data-icon="inline-start" aria-hidden="true" />
            )}
            {t("common.retry")}
          </Button>
        </AlertAction>
      )}
    </Alert>
  )
}

/** Why it couldn't be read, in the words of the tab's data source (DEF-046). */
function LoadFailureDescription({
  kind,
  subject,
}: {
  kind: AppErrorKind
  subject: LoadSubject
}) {
  const failures = useFailureMessages()
  return <AlertDescription>{failures.load(subject, kind)}</AlertDescription>
}

/**
 * What an expired session asks for, by mode: Reconnect, or Sign in again (STY-109 D12),
 * to load the latest roadmaps, or members, which only API mode has.
 */
function ExpiredDescription({ subject }: { subject: LoadSubject }) {
  const { t } = useTranslation()
  const { mode } = useAuth()
  if (subject === "members") {
    return <AlertDescription>{t("members.expired")}</AlertDescription>
  }
  if (subject === "snapshot") {
    return (
      <AlertDescription>{t("roadmaps.snapshots.expired")}</AlertDescription>
    )
  }
  if (subject === "comparison") {
    return (
      <AlertDescription>{t("roadmaps.comparison.expired")}</AlertDescription>
    )
  }
  if (subject === "snapshotHistory" || subject === "snapshotHistoryMore") {
    return (
      <AlertDescription>
        {t("roadmaps.snapshots.history.expired")}
      </AlertDescription>
    )
  }
  return (
    <AlertDescription>
      {t(
        mode === "api"
          ? "roadmaps.expired.descriptionApi"
          : "roadmaps.expired.description",
      )}
    </AlertDescription>
  )
}
