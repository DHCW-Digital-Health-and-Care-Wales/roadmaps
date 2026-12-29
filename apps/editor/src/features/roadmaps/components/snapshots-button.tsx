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
  children?: ReactNode
}

/** Opens the same version history panel from roadmap tools and saved pages. */
export function SnapshotsButton(props: SnapshotsButtonProps) {
  const { t } = useTranslation()
  const label = props.children ?? t("roadmaps.snapshots.history.trigger")

  const { onOpenHistory, variant = "secondary", size = "sm", ref } = props
  return (
    <Button
      ref={ref}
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
