import { HistoryIcon } from "lucide-react"
import type { ReactNode, Ref } from "react"
import { useTranslation } from "react-i18next"

import { actionLinkClasses } from "@/components/layout/text-link-classes"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface SnapshotsButtonBaseProps {
  onOpenHistory: (from: HTMLElement | null) => void
  ref?: Ref<HTMLButtonElement> | undefined
  children?: ReactNode
}

export type SnapshotsButtonProps =
  | (SnapshotsButtonBaseProps & {
      variant: "link"
      /** Foreground colour for `variant="link"`: `"inherit"` inside tinted strips, `"link"` on neutral/amber surfaces. */
      linkTone?: "inherit" | "link"
    })
  | (SnapshotsButtonBaseProps & {
      variant?: "default" | "secondary"
      size?: "default" | "sm"
    })

/**
 * Reusable dialog trigger opening the `Snapshots` history panel across the draft
 * header (`variant="link"`), read-only snapshot banners (`FramedPaperSnapshot`,
 * `LatestDraftSnapshotBanner`) and recovery panels (`3R2` Choose another version,
 * `3L5` snapshot failure; `STY-188` D6, D8, D15, D17).
 */
export function SnapshotsButton(props: SnapshotsButtonProps) {
  const { t } = useTranslation()
  const label = props.children ?? t("roadmaps.snapshots.history.trigger")

  if (props.variant === "link") {
    const { onOpenHistory, linkTone = "inherit", ref } = props
    return (
      <button
        ref={ref}
        type="button"
        aria-haspopup="dialog"
        onClick={(event) => {
          onOpenHistory(event.currentTarget)
        }}
        className={cn(
          actionLinkClasses,
          linkTone === "link" && "text-link",
          "hover:text-link-hover",
        )}
      >
        <HistoryIcon aria-hidden="true" className="size-4 shrink-0" />
        {label}
      </button>
    )
  }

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
      {label}
    </Button>
  )
}
