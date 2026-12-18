import type { TFunction } from "i18next"
import { UploadIcon } from "lucide-react"
import type { RefObject } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { formatDateAndTime } from "@/i18n/format-date-time"
import { cn } from "@/lib/utils"

import type { PublishAction } from "./pending-changes-store"
import type { ScratchSyncPhase } from "./scratch-sync-policy"

/** Quiet API-mode sync status shown beneath the private-edits count (`1A1`, STY-186). */
interface PrivateEditsStatus {
  readonly phase: ScratchSyncPhase
  readonly updatedAt: number | null
  readonly version: string | null
}

export interface PendingBarProps {
  action: PublishAction
  /** How many changes are pending. */
  count: number
  discardButton: RefObject<HTMLButtonElement | null>
  publishButton: RefObject<HTMLButtonElement | null>
  /** Publish is unavailable, though focusable. */
  publishHeld: boolean
  /** A publish is under way. */
  publishing: boolean
  /** Discard is unavailable, though focusable. */
  discardHeld: boolean
  /** API-mode private-edit status; omit or pass `null` in Google Sheets mode. */
  privateEdits?: PrivateEditsStatus | null | undefined
  /** Called with the button to return to. Null hides the action after edit access is lost. */
  onPublish: ((from: HTMLButtonElement) => void) | null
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
 * A roadmap's pending changes at the foot of the screen (STY-052 S2): their count, then
 * Publish (or Save, STY-025 S11) and Discard, short labels whose names say what they
 * act on (D11, D18). In API mode (`privateEdits`), shows `<N> private edits` with a
 * quiet sync status sub-line (`1A1`, STY-186 D3–D4) and `"Save to shared draft"` as the
 * primary action (STY-187 S1). One row at every width in Google Sheets mode (STY-060 S6,
 * D3) and responsive wrapping in API mode so longer English/Welsh labels fit at 375px:
 * on a phone the count wraps where it must, and the primary button drops its icon and
 * both buttons some padding, to give it room (D5). After access is lost, only Discard
 * remains (STY-181).
 */
export function PendingBar({
  action,
  count,
  discardButton,
  publishButton,
  publishHeld,
  publishing,
  discardHeld,
  privateEdits = null,
  onPublish,
  onDiscard,
}: PendingBarProps) {
  const { t } = useTranslation()
  const subline = privateEdits ? syncSubline(privateEdits, t) : null

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3",
        privateEdits && "flex-wrap gap-y-2",
      )}
    >
      {privateEdits ? (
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
      ) : (
        <p className="min-w-0 font-bold" role="status">
          {t(
            `roadmaps.publish.pending.${action === "draft" ? "save" : action}`,
            { count },
          )}
        </p>
      )}
      <div
        className={cn(
          "flex gap-3",
          privateEdits ? "flex-wrap max-sm:gap-2" : "shrink-0",
        )}
      >
        {onPublish && (
          <Button
            ref={publishButton}
            phone="compact"
            disabled={publishHeld}
            focusableWhenDisabled
            aria-busy={publishing}
            aria-label={t(`roadmaps.publish.action.${action}`)}
            onClick={(event) => {
              onPublish(event.currentTarget)
            }}
          >
            <UploadIcon
              data-icon="inline-start"
              aria-hidden="true"
              className="max-sm:hidden"
            />
            {t(`roadmaps.publish.bar.${action}`)}
          </Button>
        )}
        <Button
          ref={discardButton}
          variant="secondary"
          phone="compact"
          disabled={discardHeld}
          focusableWhenDisabled
          aria-label={t(
            privateEdits
              ? "roadmaps.privateEdits.discardAction"
              : "roadmaps.publish.discardAll",
          )}
          onClick={onDiscard}
        >
          {t("roadmaps.publish.bar.discard")}
        </Button>
      </div>
    </div>
  )
}
