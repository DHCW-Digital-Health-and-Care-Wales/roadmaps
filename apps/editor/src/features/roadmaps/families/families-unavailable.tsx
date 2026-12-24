import { TriangleAlertIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { DismissibleNotice } from "@/components/layout/dismissible-notice"
import { cn } from "@/lib/utils"

export interface FamiliesUnavailableProps {
  /** `alert` in an open form, whose Save it explains; `note` in place of the list. */
  role: "note" | "alert"
}

/** Says the families can't be changed without a usable list (STY-029 S7). */
export function FamiliesUnavailable({ role }: FamiliesUnavailableProps) {
  const { t } = useTranslation()
  return (
    <DismissibleNotice
      role={role}
      variant="warning"
      Icon={TriangleAlertIcon}
      title={t("roadmaps.families.unavailable.title")}
      className={cn(role === "note" && "max-w-2xl")}
    >
      <p>{t("roadmaps.families.unavailable.description")}</p>
    </DismissibleNotice>
  )
}
