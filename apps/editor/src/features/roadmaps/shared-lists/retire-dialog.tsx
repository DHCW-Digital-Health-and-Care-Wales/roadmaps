import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query"
import { CircleAlertIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  Alert,
  AlertAction,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { Category } from "@/domain/roadmap/category"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import type { ListEntryUsage } from "@/domain/roadmap/tenant-lists-admin-repository"
import { useSessionAction } from "@/features/auth/session-action"
import { useAuth } from "@/features/auth/use-auth"
import { toAppError, type AppErrorKind } from "@/lib/errors"

import { useFailureMessages } from "../failure-messages"
import { JOIN_READ, roadmapListQueryOptions } from "../hooks/roadmap-queries"
import { useRoadmapRepository } from "../roadmap-repository-context"
import { useRoadmapKeys } from "../roadmap-scope"
import { AffectedRoadmapGroups, AffectedTotals } from "./affected-roadmaps"
import { affectsNothing } from "./change-impact"
import {
  RetirementDialog,
  type RetirementDialogState,
  type RetirementTarget,
} from "./retirement-dialog"
import {
  namedImpact,
  READ_NOW,
  usageUnlessGone,
  type EntryListQuery,
} from "./usage-reads"

export interface RetireDialogProps<
  Entry extends Category | Organisation,
  Key extends QueryKey,
>
  extends RetirementDialogState, RetirementTarget<Entry> {
  /** The query of the list the entry is in, as its page reads it. */
  listQuery: EntryListQuery<Key>
  readUsage: (options: RepositoryReadOptions) => Promise<ListEntryUsage>
}

/**
 * Retiring an entry, asked with what uses it, read afresh as the dialog opens: until that
 * answers it can't be confirmed (STY-247 D11). An entry found gone closes the dialog.
 */
export function RetireDialog<
  Entry extends Category | Organisation,
  Key extends QueryKey,
>({ listQuery, readUsage, ...dialog }: RetireDialogProps<Entry, Key>) {
  const { list, entry, write, open, onDone } = dialog
  const { t } = useTranslation()
  const failures = useFailureMessages()
  const queryClient = useQueryClient()
  const keys = useRoadmapKeys()
  const roadmapList = roadmapListQueryOptions(useRoadmapRepository(), keys)
  const connected = useAuth().state.status === "connected"
  const cancelRef = useRef<HTMLButtonElement>(null)
  // The last opening's answer is still cached as this one starts, and would come back,
  // confirmable, were this one's read cancelled as the session ends.
  const [opening] = useState(() => crypto.randomUUID())

  const usage = useQuery({
    // Outside the list's own key, which the write's read-back invalidates by prefix.
    queryKey: [...keys.all, "usage", list, entry.id, opening],
    queryFn: async ({ signal }) => {
      const read = await usageUnlessGone(
        queryClient,
        { entryId: entry.id, list: listQuery },
        () => readUsage({ signal }),
      )
      return read && namedImpact(queryClient, roadmapList, read)
    },
    ...READ_NOW,
    gcTime: 0,
    // An impact holds its roadmaps by identity, which sharing the last one's would part.
    structuralSharing: false,
    // Not once confirmed, so nothing reads it again as the dialog closes.
    enabled: connected && open && write.isIdle,
  })
  const impact = usage.isFetching ? undefined : usage.data
  const failure = usage.isFetching
    ? null
    : usageFailure(usage.error, connected || usage.data !== undefined)

  const gone = open && impact === null
  useEffect(() => {
    if (!gone) return
    onDone({ kind: "gone", messageKey: `roadmaps.families.${list}.gone` })
  }, [gone, list, onDone])

  const retry = useSessionAction(() => {
    // The button goes as the read starts.
    cancelRef.current?.focus()
    // Reconnecting starts a read of its own.
    void usage.refetch(JOIN_READ)
  })

  return (
    <RetirementDialog
      {...dialog}
      action="retire"
      ready={Boolean(impact) && failure === null}
      cancelRef={cancelRef}
    >
      {failure && (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden="true" />
          <AlertContent>
            <AlertTitle>
              {t(`roadmaps.families.${list}.failed.usage`)}
            </AlertTitle>
            <AlertDescription>
              <p>{failures.write(list, failure)}</p>
            </AlertDescription>
          </AlertContent>
          <AlertAction>
            <Button
              variant="secondary"
              size="sm"
              onClick={(event) => {
                retry(event.currentTarget)
              }}
            >
              {t("common.retry")}
            </Button>
          </AlertAction>
        </Alert>
      )}
      <div role="status" className="empty:hidden">
        {impact ? (
          affectsNothing(impact) ? (
            <p className="font-bold">
              {t(`roadmaps.families.${list}.retire.unused`)}
            </p>
          ) : (
            <AffectedTotals impact={impact} />
          )
        ) : (
          !failure && <p>{t("roadmaps.sharedLists.checkingUsage")}</p>
        )}
      </div>
      {impact && <p>{t("roadmaps.sharedLists.confirm.privateEdits")}</p>}
      <p>{t(`roadmaps.families.${list}.retire.reserved`)}</p>
      {impact && <AffectedRoadmapGroups impact={impact} />}
    </RetirementDialog>
  )
}

/** Why there is no usage to show, a read the session's end stopped having no error of its own. */
function usageFailure(
  error: Error | null,
  answerable: boolean,
): AppErrorKind | null {
  if (!answerable) return "unauthenticated"
  return error && toAppError(error).kind
}
