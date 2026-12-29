import { useRef } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { useSessionAction } from "@/features/auth/session-action"

export interface PublishVersionButtonProps {
  /** Formatted local save time included in the accessible name (WCAG 2.5.3). */
  savedTime?: string | undefined
  /** Whether a publish write or check is in flight. */
  pending?: boolean
  draft?: boolean
  quiet?: boolean
  onPublish: (from: HTMLElement | null) => void
}

/**
 * Primary `"Publish this version"` action rendered on an unpublished saved snapshot page
 * for members holding `roadmap.canPublish` (`STY-218` D2, Pass 2 §Focus). Starts its
 * accessible name with its visible label and asks to sign in first if the session has
 * expired (`useSessionAction`).
 */
export function PublishVersionButton({
  savedTime,
  pending = false,
  draft = false,
  quiet = false,
  onPublish,
}: PublishVersionButtonProps) {
  const { t } = useTranslation()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const label = t(
    draft ? "roadmaps.review.publish" : "roadmaps.snapshots.publishThisVersion",
  )
  const ariaLabel =
    savedTime !== undefined
      ? t("roadmaps.snapshots.publishThisVersionDated", { date: savedTime })
      : undefined
  const handlePress = useSessionAction(() => {
    onPublish(buttonRef.current)
  })

  return (
    <Button
      variant={quiet ? "secondary" : "default"}
      ref={buttonRef}
      size="sm"
      disabled={pending}
      focusableWhenDisabled
      aria-busy={pending}
      aria-label={ariaLabel}
      onClick={(event) => {
        handlePress(event.currentTarget)
      }}
    >
      {label}
    </Button>
  )
}
