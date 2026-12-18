import type { TFunction } from "i18next"
import { UploadIcon } from "lucide-react"
import type { RefObject } from "react"
import { useTranslation } from "react-i18next"

import { SplitButton } from "@/components/layout/split-button"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { formatDateAndTime } from "@/i18n/format-date-time"
import { useMenuChoice } from "@/lib/use-menu-choice"
import { cn } from "@/lib/utils"

import type { ScratchSyncPhase } from "./scratch-sync-policy"

/** Quiet API-mode sync status shown beneath the private-edits count (`1A1`, STY-186). */
export interface PrivateEditsStatus {
  readonly phase: ScratchSyncPhase
  readonly updatedAt: number | null
  readonly version: string | null
}

export interface PrivateEditsBarProps {
  /** How many private edits are pending. */
  count: number
  status: PrivateEditsStatus
  discardButton: RefObject<HTMLButtonElement | null>
  saveButton: RefObject<HTMLButtonElement | null>
  moreButton: RefObject<HTMLButtonElement | null>
  /** Save and the split-button caret are unavailable, though focusable. */
  saveHeld: boolean
  /** A save or save-and-publish is under way. */
  saving: boolean
  /** Discard is unavailable, though focusable. */
  discardHeld: boolean
  /** Opens `2A1` Save to shared draft; `null` hides save controls after edit access is lost. */
  onSave: ((from: HTMLButtonElement) => void) | null
  /** Opens `2A2` Save and publish directly; `null` collapses `SplitButton` to a plain button. */
  onSaveAndPublish: ((from: HTMLButtonElement) => void) | null
  onDiscard: () => void
}

function syncSubline(
  status: PrivateEditsStatus,
  t: TFunction,
): { readonly text: string; readonly className: string } | null {
  switch (status.phase) {
    case "syncing":
      return {
        text: t("roadmaps.privateEdits.status.syncing"),
        className: "text-muted-foreground",
      }
    case "saving":
      return {
        text: t("roadmaps.privateEdits.status.saving"),
        className: "text-muted-foreground",
      }
    case "discarding":
      return {
        text: t("roadmaps.privateEdits.status.discarding"),
        className: "text-muted-foreground",
      }
    case "synced":
      if (status.updatedAt !== null) {
        return {
          text: t("roadmaps.privateEdits.status.savedAt", {
            time: formatDateAndTime(status.updatedAt, t).time,
          }),
          className: "text-status-success-fg",
        }
      }
      if (status.version !== null) {
        return {
          text: t("roadmaps.privateEdits.status.saved"),
          className: "text-status-success-fg",
        }
      }
      return null
    case "sync-failed":
    case "sync-invalid":
      return {
        text: t("roadmaps.privateEdits.status.notSynced"),
        className: "text-destructive",
      }
    case "stale-conflict":
      return {
        text: t("roadmaps.privateEdits.status.outOfDate"),
        className: "text-status-warning-fg",
      }
    case "forbidden":
      return {
        text: t("roadmaps.privateEdits.status.tabOnly"),
        className: "text-status-warning-fg",
      }
    default:
      return null
  }
}

/**
 * API-mode private-edits foot bar (`2B1`, STY-217 D4): stacks the count and quiet sync
 * status above the actions below `sm` so English (`Save to shared draft` + `▾` +
 * `Discard`) and Welsh (`Cadw i'r drafft a rennir` + `▾` + `Gwaredu`) fit cleanly on a
 * 375px phone without disturbing Google Sheets mode's single-row `PendingBar`. When
 * `onSaveAndPublish` is `null` (`!roadmap.canPublish`), `SplitButton` collapses to a
 * plain button; when `onSave` is `null` (`!roadmap.canEdit`), only `Discard` remains.
 */
export function PrivateEditsBar({
  count,
  status,
  discardButton,
  saveButton,
  moreButton,
  saveHeld,
  saving,
  discardHeld,
  onSave,
  onSaveAndPublish,
  onDiscard,
}: PrivateEditsBarProps) {
  const { t } = useTranslation()
  const subline = syncSubline(status, t)
  const { choose, onOpenChangeComplete } = useMenuChoice<undefined>(() => {
    if (saveHeld || !onSaveAndPublish) return
    const trigger = moreButton.current
    if (trigger) {
      onSaveAndPublish(trigger)
    }
  })

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div className="flex min-w-0 flex-col">
        <p className="min-w-0 font-bold" role="status">
          {t("roadmaps.privateEdits.count", { count })}
        </p>
        {subline && (
          <p className={cn("min-w-0 text-body-xs", subline.className)}>
            {subline.text}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:gap-3">
        {onSave && (
          <SplitButton
            ref={saveButton}
            menuTriggerRef={moreButton}
            phone="compact"
            side="top"
            align="end"
            disabled={saveHeld}
            focusableWhenDisabled
            aria-busy={saving}
            aria-label={t("roadmaps.publish.action.draft")}
            groupLabel={t("roadmaps.draftSave.splitButton.group")}
            menuLabel={t("roadmaps.draftSave.splitButton.moreOptions")}
            onClick={(event) => {
              onSave(event.currentTarget)
            }}
            onMenuOpenChangeComplete={onOpenChangeComplete}
            menu={
              onSaveAndPublish ? (
                <DropdownMenuItem
                  onClick={() => {
                    choose(undefined)
                  }}
                >
                  <UploadIcon aria-hidden="true" />
                  {t("roadmaps.draftSave.saveAndPublish.shortcut")}
                </DropdownMenuItem>
              ) : undefined
            }
          >
            <UploadIcon
              data-icon="inline-start"
              aria-hidden="true"
              className="max-sm:hidden"
            />
            {t("roadmaps.publish.bar.draft")}
          </SplitButton>
        )}
        <Button
          ref={discardButton}
          variant="secondary"
          phone="compact"
          disabled={discardHeld}
          focusableWhenDisabled
          aria-label={t("roadmaps.privateEdits.discardAction")}
          onClick={onDiscard}
        >
          {t("roadmaps.publish.bar.discard")}
        </Button>
      </div>
    </div>
  )
}
