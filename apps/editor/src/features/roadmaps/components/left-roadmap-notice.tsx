import { CircleCheckIcon } from "lucide-react"
import { useEffect, useRef } from "react"
import { Trans, useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import type { LocalisedText } from "@/domain/roadmap/localised-text"

import { ContentText } from "./content-text"

export interface LeftRoadmapNoticeProps {
  /** The roadmap's title, as shown in the interface's language. */
  title: LocalisedText
  /** The person's pending edits on it were discarded. */
  discarded: boolean
  /** The roadmap is now read-only to them. */
  viewOnly: boolean
  onDismiss: () => void
}

/**
 * Says, above a roadmap's page, that the person has unassigned themselves from it, and
 * what became of their pending edits (STY-168 D7, `3C4`). It takes focus as it shows, as
 * the panel it replaces had it, and stays until dismissed.
 */
export function LeftRoadmapNotice({
  title,
  discarded,
  viewOnly,
  onDismiss,
}: LeftRoadmapNoticeProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.focus()
  }, [])
  const body = viewOnly
    ? t(
        discarded
          ? "roadmaps.assignedLeads.left.discarded"
          : "roadmaps.assignedLeads.left.viewOnly",
      )
    : discarded
      ? t("roadmaps.assignedLeads.left.discardedOnly")
      : null
  return (
    <DismissibleNotice
      ref={ref}
      tabIndex={-1}
      role="status"
      variant="success"
      Icon={CircleCheckIcon}
      title={
        <Trans
          i18nKey="roadmaps.assignedLeads.left.title"
          components={{ title: <ContentText value={title} /> }}
        />
      }
      onDismiss={onDismiss}
      className="max-w-2xl outline-none focus-visible:focus-ring"
    >
      {body && <p>{body}</p>}
    </DismissibleNotice>
  )
}
