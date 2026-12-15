import { useRef, type RefObject } from "react"
import { Trans, useTranslation } from "react-i18next"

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
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { useSessionAction } from "@/features/auth/session-action"
import { ContentText } from "@/features/roadmaps/components/content-text"

/** How many roadmaps the question names before counting the rest (D6). */
const NAMED = 3

/**
 * Before `Save changes` unassigns a member from roadmaps they keep the role to edit
 * (STY-169 D6, `1B6`, `3B2`): which, in title order, the first three named; that their
 * edit access ends straight away and their unpublished changes can no longer be
 * published; and whether any roadmap is left with no lead. Cancel takes focus, and
 * closing returns it to Save changes, as does `open` turning false under it.
 */
export function UnassignRoadmapsQuestion({
  open,
  name,
  roadmaps,
  leaderless,
  onConfirm,
  onClose,
  onClosed,
  returnTo,
}: {
  open: boolean
  name: string
  /** The roadmaps to unassign, in title order. */
  roadmaps: readonly Roadmap[]
  /** Of those, the roadmaps no other lead would be left on. */
  leaderless: readonly Roadmap[]
  onConfirm: () => void
  onClose: () => void
  /** Once it has closed, its closing animation done. */
  onClosed: () => void
  returnTo: RefObject<HTMLElement | null>
}) {
  const { t } = useTranslation()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirm = useSessionAction(onConfirm)
  const count = roadmaps.length
  const [first] = roadmaps
  const [firstLeaderless] = leaderless
  const more = count - NAMED
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed()
      }}
    >
      <AlertDialogContent initialFocus={cancelRef} finalFocus={returnTo}>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            <Trans
              i18nKey="members.manage.unassign.title"
              count={count}
              values={{ name, count }}
              components={{
                title: first ? <ContentText value={first.title} /> : <></>,
              }}
            />
          </AlertDialogTitle>
          {/* A list can't sit in a paragraph, so the description is a block of them. */}
          <AlertDialogDescription render={<div />}>
            <div className="flex flex-col gap-2">
              {count > 1 && (
                <div className="flex flex-col gap-1">
                  <ul className="list-disc ps-6 wrap-anywhere">
                    {roadmaps.slice(0, NAMED).map((roadmap) => (
                      <li key={roadmap.id}>
                        <ContentText value={roadmap.title} />
                      </li>
                    ))}
                  </ul>
                  {more > 0 && (
                    <p>
                      {t("members.manage.unassign.others", { count: more })}
                    </p>
                  )}
                </div>
              )}
              <p>{t("members.manage.unassign.description", { count })}</p>
              {firstLeaderless && (
                <p className="wrap-anywhere">
                  <Trans
                    i18nKey="members.manage.unassign.lastLead"
                    count={leaderless.length}
                    values={{ count: leaderless.length }}
                    components={{
                      title: <ContentText value={firstLeaderless.title} />,
                    }}
                  />
                </p>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            variant="destructive"
            onClick={(event) => {
              confirm(event.currentTarget)
            }}
          >
            {t("members.manage.unassign.confirm")}
          </Button>
          <AlertDialogCancel ref={cancelRef}>
            {t("common.cancel")}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
