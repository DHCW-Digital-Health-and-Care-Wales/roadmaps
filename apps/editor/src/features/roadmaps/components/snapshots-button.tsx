import { HistoryIcon } from "lucide-react"
import type { ReactNode, Ref } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface SnapshotsButtonProps {
  variant?: "default" | "secondary"
  size?: "default" | "sm" | "icon"
  onOpenHistory: (from: HTMLElement | null) => void
  ref?: Ref<HTMLButtonElement> | undefined
  /** Lets the panel find the button that took this one's place, to give focus back. */
  id?: string | undefined
  children?: ReactNode
}

/** Opens the same version history panel from roadmap tools and saved pages. */
export function SnapshotsButton({
  onOpenHistory,
  variant = "secondary",
  size = "sm",
  ref,
  id,
  children,
}: SnapshotsButtonProps) {
  const { t } = useTranslation()
  const label = children ?? t("roadmaps.snapshots.history.trigger")
  return (
    <Button
      ref={ref}
      id={id}
      type="button"
      variant={variant}
      size={size}
      aria-haspopup="dialog"
      onClick={(event) => {
        onOpenHistory(event.currentTarget)
      }}
    >
      <HistoryIcon data-icon="inline-start" aria-hidden="true" />
      <span className={cn(size === "icon" && "sr-only")}>{label}</span>
    </Button>
  )
}
