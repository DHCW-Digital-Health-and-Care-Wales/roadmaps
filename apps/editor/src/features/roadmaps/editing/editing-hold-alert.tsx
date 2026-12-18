import { TriangleAlertIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"

import { type EditingHoldReason, useEditingHold } from "./editing-hold-context"

function holdMessageKey(reason: EditingHoldReason) {
  switch (reason) {
    case "loading":
      return "roadmaps.privateEdits.holdReason.loading" as const
    case "load-failed":
      return "roadmaps.privateEdits.holdReason.loadFailed" as const
    case "stale-conflict":
      return "roadmaps.privateEdits.holdReason.staleConflict" as const
    case "unreadable":
      return "roadmaps.privateEdits.holdReason.unreadable" as const
  }
}

export interface EditingHoldAlertProps {
  className?: string | undefined
}

/**
 * Inline warning shown inside an open edit dialog, removal dialog or Quick add form when
 * API-mode private-edit sync is holding edits (STY-186 D12). Renders nothing when unheld.
 */
export function EditingHoldAlert({ className }: EditingHoldAlertProps) {
  const { t } = useTranslation()
  const hold = useEditingHold()
  if (!hold.held) return null
  return (
    <Alert variant="warning" className={className}>
      <TriangleAlertIcon aria-hidden="true" />
      <AlertContent>
        <AlertDescription>{t(holdMessageKey(hold.reason))}</AlertDescription>
      </AlertContent>
    </Alert>
  )
}
