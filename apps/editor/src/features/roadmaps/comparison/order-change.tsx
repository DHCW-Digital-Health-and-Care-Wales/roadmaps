import { ArrowUpDownIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import type { OrderChange } from "@/domain/roadmap/compare-versions"

import { ContentText } from "../components/content-text"

/** Beside a horizon's or section's heading, says that its items are in another order. */
export function OrderChangedLabel({ id }: { id?: string | undefined }) {
  const { t } = useTranslation()
  return (
    <Badge id={id} variant="info">
      <ArrowUpDownIcon aria-hidden="true" />
      {t("roadmaps.edit.order.changed")}
    </Badge>
  )
}

/** The items both versions have in a place, in the order of the version it is named for. */
export function OrderedTitles({
  items,
  labelledBy,
}: {
  items: OrderChange["before"]
  labelledBy: string
}) {
  return (
    <ol aria-labelledby={labelledBy} className="list-decimal pl-5 text-body-xs">
      {items.map(({ id, title }) => (
        <li key={id} className="wrap-break-word">
          <ContentText value={title} />
        </li>
      ))}
    </ol>
  )
}
