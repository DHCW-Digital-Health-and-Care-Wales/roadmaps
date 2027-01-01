import { LinkIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"

/** The label of the item the page's address names, in the moved mark's tone (STY-315). */
export function LinkedLabel() {
  const { t } = useTranslation()
  return (
    <Badge variant="success">
      <LinkIcon data-icon="inline-start" aria-hidden="true" />
      {t("roadmaps.items.linked.label")}
    </Badge>
  )
}
