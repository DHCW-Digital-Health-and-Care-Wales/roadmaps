import { LinkIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"

/** Says in words that an item or a person is the one the page's address names (STY-315). */
export function LinkedLabel() {
  const { t } = useTranslation()
  return (
    <Badge variant="success">
      <LinkIcon data-icon="inline-start" aria-hidden="true" />
      {t("common.linked.label")}
    </Badge>
  )
}
