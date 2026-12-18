import { useRef } from "react"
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
import type { Lead } from "@/domain/assignments/roadmap-assignments"
import type { LocalisedText } from "@/domain/roadmap/localised-text"
import { formatNameList } from "@/i18n/format-name-list"

import { ContentText } from "./content-text"

/**
 * Unassigning a lead (`3B2`), or the person unassigning themselves (`3A3`, D2): what it
 * ends, any pending edits of theirs it discards, and who leads the roadmap after it, or
 * that no one will (D4). Cancel takes focus; the destructive action is the only solid red
 * on the page. Neither closes while the change is being made.
 */
export function UnassignLeadQuestion({
  lead,
  self,
  editsAny,
  title,
  others,
  pendingCount,
  busy,
  onConfirm,
  onClose,
  finalFocus,
}: {
  lead: Lead
  self: boolean
  /** Whether the signed-in person may edit every roadmap in the tenant (`roadmaps:edit-any`). */
  editsAny: boolean
  title: LocalisedText
  /** The leads who stay. */
  others: readonly Lead[]
  pendingCount: number
  busy: boolean
  onConfirm: (from: HTMLElement | null) => void
  onClose: () => void
  finalFocus: () => HTMLElement | boolean
}) {
  const { t } = useTranslation()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const name = lead.displayName
  const components = { title: <ContentText value={title} /> }
  const discards = self && !editsAny && pendingCount > 0
  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
    >
      <AlertDialogContent initialFocus={cancelRef} finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            <Trans
              i18nKey={
                self
                  ? "roadmaps.assignedLeads.unassign.titleSelf"
                  : "roadmaps.assignedLeads.unassign.title"
              }
              values={{ name }}
              components={components}
            />
          </AlertDialogTitle>
          <AlertDialogDescription render={<div />}>
            <p>
              {t(
                self
                  ? editsAny
                    ? "roadmaps.assignedLeads.unassign.descriptionSelfAdmin"
                    : "roadmaps.assignedLeads.unassign.descriptionSelf"
                  : "roadmaps.assignedLeads.unassign.description",
              )}
            </p>
            {discards && (
              <p>
                {t("roadmaps.assignedLeads.unassign.discards", {
                  count: pendingCount,
                })}
              </p>
            )}
            <p className="wrap-anywhere">
              {others.length === 0
                ? t("roadmaps.assignedLeads.unassign.lastLead")
                : t("roadmaps.assignedLeads.unassign.remains", {
                    count: others.length,
                    // Every lead who stays, as the panel names them all.
                    names: formatNameList(
                      others.map((other) => other.displayName),
                      t,
                      { max: others.length },
                    ),
                  })}
            </p>
            {!self && (
              <p className="wrap-anywhere">
                {t("roadmaps.assignedLeads.unassign.again", { name })}
              </p>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            variant="destructive"
            disabled={busy}
            focusableWhenDisabled
            aria-busy={busy}
            onClick={(event) => {
              onConfirm(event.currentTarget)
            }}
          >
            {self
              ? t(
                  discards
                    ? "roadmaps.assignedLeads.unassign.confirmSelfDiscarding"
                    : "roadmaps.assignedLeads.unassign.confirmSelf",
                )
              : t("roadmaps.assignedLeads.unassign.confirm", { name })}
          </Button>
          <AlertDialogCancel ref={cancelRef} disabled={busy}>
            {t("common.cancel")}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
