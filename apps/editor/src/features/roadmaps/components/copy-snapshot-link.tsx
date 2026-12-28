import { CheckIcon, Link2Icon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import type { CopyLinkFeedback } from "../hooks/use-copy-snapshot-link"

export interface CopySnapshotLinkButtonProps {
  copied: boolean
  /** Its accessible name: which link it copies, starting with its visible label. */
  name: string
  onCopy: () => void
}

/**
 * Copy link button for a saved snapshot or a comparison of two. Keeps its visible label
 * `"Copy link"` unchanged while its accessible name starts with it (WCAG 2.5.3).
 */
export function CopySnapshotLinkButton({
  copied,
  name,
  onCopy,
}: CopySnapshotLinkButtonProps) {
  const { t } = useTranslation()
  const Icon = copied ? CheckIcon : Link2Icon
  return (
    <Button
      type="button"
      variant="frame"
      size="sm"
      aria-label={name}
      onClick={onCopy}
    >
      <Icon data-icon="inline-start" aria-hidden="true" />
      {t("roadmaps.snapshots.copyLink")}
    </Button>
  )
}

export interface CopySnapshotLinkStatusProps {
  feedback: CopyLinkFeedback | null
  message: string
  className?: string | undefined
}

/** Polite status line announcing clipboard copy success or the address-bar fallback. */
export function CopySnapshotLinkStatus({
  feedback,
  message,
  className,
}: CopySnapshotLinkStatusProps) {
  return (
    <p
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={cn("text-body-xs", feedback === null ? "sr-only" : className)}
    >
      <span key={feedback?.serial}>{message}</span>
    </p>
  )
}
