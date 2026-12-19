import { HistoryIcon } from "lucide-react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"

export interface SnapshotsButtonProps {
  onOpenHistory: (from: HTMLElement | null) => void
  variant?: "default" | "secondary"
  size?: "default" | "sm"
  children?: ReactNode
}

/**
 * Reusable dialog trigger opening the `Snapshots` history panel from read-only
 * snapshot banners (`FramedPaperSnapshot`, `LatestDraftSnapshotBanner`) and recovery
 * panels (`3R2` Choose another version, `3L5` snapshot failure; `STY-188` D6, D15, D17).
 */
export function SnapshotsButton({
  onOpenHistory,
  variant = "secondary",
  size = "sm",
  children,
}: SnapshotsButtonProps) {
  const { t } = useTranslation()
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      aria-haspopup="dialog"
      onClick={(event) => {
        onOpenHistory(event.currentTarget)
      }}
    >
      <HistoryIcon data-icon="inline-start" aria-hidden="true" />
      {children ?? t("roadmaps.snapshots.history.trigger")}
    </Button>
  )
}
