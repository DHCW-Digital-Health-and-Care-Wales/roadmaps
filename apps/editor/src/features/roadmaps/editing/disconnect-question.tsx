import { Link } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { MAIN_ID } from "@/components/layout/main-landmark"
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
import type { AuthMode } from "@/domain/auth/auth-client"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useAuth } from "@/features/auth/use-auth"
import { isPlainClick } from "@/lib/plain-click"

import { ContentText } from "../components/content-text"
import { useRoadmaps } from "../hooks/use-roadmaps"
import { useDisconnectQuestion } from "./disconnect-question-context"
import {
  useChangedRoadmapCountInTab,
  usePendingChanges,
} from "./pending-changes-context"
import {
  useUnsyncedRoadmapCountInTab,
  useUnsyncedRoadmapIds,
} from "./use-scratch-sync"
import { useWorkspaceLinks } from "../navigation/workspace-links"

/** The roadmaps with changes, and how many there are. */
interface ChangedRoadmaps {
  /** Every tenant's, in the tab (STY-129 S3). */
  count: number
  /** Those of them the scope's roadmap list holds, none while it is unread. */
  roadmaps: readonly Roadmap[]
}

function sameChangedRoadmaps(
  left: ChangedRoadmaps,
  right: ChangedRoadmaps,
): boolean {
  return (
    left.count === right.count &&
    left.roadmaps.length === right.roadmaps.length &&
    left.roadmaps.every((roadmap, index) => roadmap === right.roadmaps[index])
  )
}

/**
 * The roadmaps with changes while the question `open` (pending in Sheets mode; unsynced
 * local edits in API mode, STY-198 S1), following them as a read or sync settles one;
 * once it closes, what it showed, so its text does not change as it fades.
 */
function useChangedRoadmaps(
  open: boolean,
  mode: AuthMode,
): {
  shown: ChangedRoadmaps
  current: ChangedRoadmaps
} {
  const pendingCount = useChangedRoadmapCountInTab()
  const unsyncedCount = useUnsyncedRoadmapCountInTab()
  const { changes } = usePendingChanges()
  const unsyncedIds = useUnsyncedRoadmapIds()
  const { data: listed } = useRoadmaps()
  const current: ChangedRoadmaps = {
    count: mode === "api" ? unsyncedCount : pendingCount,
    roadmaps: (listed ?? []).filter(({ id }) =>
      mode === "api" ? unsyncedIds.has(id) : changes.has(id),
    ),
  }
  const [shown, setShown] = useState(current)
  if (open && !sameChangedRoadmaps(shown, current)) setShown(current)
  return { shown, current }
}

/**
 * Disconnect with pending edits: keep them for the next connection, discard, or stay. It
 * counts every tenant's in the tab, and names each roadmap with changes in the
 * workspace open, as a link to it (STY-055 D2, STY-129 S3); choosing one closes the
 * question, leaving the changes and the connection as they are, and moves focus to the
 * page it opens. Should a read leave nothing to keep while it is open, it disconnects, as
 * Disconnect does at once with nothing pending. In API mode, Sign out offers no Keep: the
 * next person to sign in may be someone else (STY-109 D10).
 */
export function DisconnectQuestion() {
  const { t } = useTranslation()
  const { mode } = useAuth()
  const links = useWorkspaceLinks()
  const { open, onKeep, onDiscard, onCancel } = useDisconnectQuestion()
  const { shown, current } = useChangedRoadmaps(open, mode)
  const chosenRef = useRef(false)
  useEffect(() => {
    if (open) chosenRef.current = false
  }, [open])
  const nothingToKeep = open && current.count === 0
  useEffect(() => {
    if (nothingToKeep) onKeep()
  }, [nothingToKeep, onKeep])
  const { count, roadmaps } = shown
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel()
      }}
      onOpenChangeComplete={(opened) => {
        if (!opened && chosenRef.current) {
          document.getElementById(MAIN_ID)?.focus({ preventScroll: true })
        }
      }}
    >
      <AlertDialogContent
        // Back to Disconnect, unless a link was chosen: then focus goes to the page it
        // opens once this has closed, as the router's own move of focus could not reach
        // it while this was modal, and Base UI would carry on to its first control.
        finalFocus={() => !chosenRef.current}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t(
              mode === "api"
                ? "auth.api.signOutQuestion.title"
                : "roadmaps.disconnect.title",
            )}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t(
              mode === "api"
                ? "auth.api.signOutQuestion.description"
                : "roadmaps.disconnect.description",
              { count },
            )}
          </AlertDialogDescription>
          {roadmaps.length > 0 && (
            <ul
              aria-label={t(
                mode === "api"
                  ? "auth.api.signOutQuestion.listLabel"
                  : "layout.navigation.unpublished",
                { count },
              )}
              className="list-disc ps-5 text-body"
            >
              {roadmaps.map((roadmap) => (
                <li key={roadmap.id}>
                  <Link
                    {...links.roadmap(roadmap.id)}
                    className={textLinkClasses}
                    onClick={(event) => {
                      if (!isPlainClick(event)) return
                      chosenRef.current = true
                      onCancel()
                    }}
                  >
                    <ContentText value={roadmap.title} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          {mode === "sheets" && (
            <Button onClick={onKeep}>{t("roadmaps.disconnect.keep")}</Button>
          )}
          <Button variant="destructive" onClick={onDiscard}>
            {t(
              mode === "api"
                ? "auth.api.signOutQuestion.confirm"
                : "roadmaps.disconnect.discard",
            )}
          </Button>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
