import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

const TONE_CLASSES = {
  muted: "border-input bg-muted",
  info: "border-status-info-border bg-status-info-bg text-status-info-fg",
} as const

export interface StatusStripProps {
  tone: keyof typeof TONE_CLASSES
  icon: ReactNode
  title: string
  note: ReactNode
  action?: ReactNode
}

/**
 * Calm left-bordered header notice strip shared by `NotPublishedNotice` (`3A4`) and
 * `PublicationStatus`'s unpublished-draft-changes cue (`3A2` / `3A3`, STY-228). Renders
 * without `role="status"` or `aria-live` so page loads never double-announce.
 */
export function StatusStrip({
  tone,
  icon,
  title,
  note,
  action,
}: StatusStripProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-3 border-l-4 py-3 pr-3 pl-4",
        TONE_CLASSES[tone],
      )}
    >
      <p className="flex min-w-48 flex-1 items-start gap-2.5 text-body-xs">
        {icon}
        <span>
          <strong>{title}</strong>
          <br />
          {note}
        </span>
      </p>
      {action}
    </div>
  )
}
