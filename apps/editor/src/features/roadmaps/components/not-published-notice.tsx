import { EyeOffIcon } from "lucide-react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { StatusStrip } from "./status-strip"

export interface NotPublishedNoticeProps {
  /** "Review draft" ("Publish roadmap" in Sheets), for a member who may publish it. */
  action?: ReactNode
}

/**
 * Says a roadmap is not on the public site, on its page, with the action that puts it
 * there for a member who may (STY-139 S2): one strip under the facts, the only thing in
 * the header that asks for attention, gone once the roadmap is published.
 */
export function NotPublishedNotice({ action }: NotPublishedNoticeProps) {
  const { t } = useTranslation()
  return (
    <StatusStrip
      tone="muted"
      icon={
        <EyeOffIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      }
      title={t("roadmaps.notPublished")}
      note={t("roadmaps.notPublishedNote")}
      action={action}
    />
  )
}
