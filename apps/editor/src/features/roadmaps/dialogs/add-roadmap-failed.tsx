import { CircleAlertIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import type { AppError } from "@/lib/errors"

import { useFailureMessages } from "../failure-messages"

export interface AddRoadmapFailedProps {
  failure: AppError
  onDismiss: () => void
  /** Where it sits: the form's footer, above the buttons. */
  className?: string
}

/**
 * Why a roadmap couldn't be added, and who can put it right (STY-041 S7). What was typed
 * stays in the form.
 */
export function AddRoadmapFailed({
  failure,
  onDismiss,
  className,
}: AddRoadmapFailedProps) {
  const { t } = useTranslation()
  const failures = useFailureMessages()
  return (
    <DismissibleNotice
      role="alert"
      className={className}
      variant="destructive"
      Icon={CircleAlertIcon}
      title={t("roadmaps.add.failed.title")}
      onDismiss={onDismiss}
    >
      <p>{failures.write("add", failure.kind)}</p>
    </DismissibleNotice>
  )
}
