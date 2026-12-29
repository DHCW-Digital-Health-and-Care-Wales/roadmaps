import { ArrowUpDownIcon } from "lucide-react"
import { type ReactNode, useId } from "react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import type { OrderChange } from "@/domain/roadmap/compare-versions"
import { cn } from "@/lib/utils"

import { ContentText } from "../components/content-text"
import type { ComparedVersion } from "./compared-versions"
import type { ChangeJump } from "./use-change-jump"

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

/** A place's heading over the items both versions have in it, in each version's order (S3). */
export function OrderChanged({
  order,
  heading,
  headingId,
  from,
  to,
  jump,
}: {
  order: OrderChange
  heading: ReactNode
  headingId: string
  from: ComparedVersion
  to: ComparedVersion
  jump: ChangeJump
}) {
  const labelId = useId()
  const target = jump.targetProps(order)
  return (
    <div
      role="group"
      aria-labelledby={`${headingId} ${labelId}`}
      {...target}
      // Room between the words and the outline of a change gone to.
      className={cn("-m-2 flex flex-col gap-3 p-2", target.className)}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {heading}
        <OrderChangedLabel id={labelId} />
      </div>
      <div className="grid grid-cols-1 gap-x-8 gap-y-3 @lg:grid-cols-2">
        <OneOrder version={from} items={order.before} />
        <OneOrder version={to} items={order.after} />
      </div>
    </div>
  )
}

function OneOrder({
  version,
  items,
}: {
  version: ComparedVersion
  items: OrderChange["before"]
}) {
  const nameId = useId()
  return (
    <div className="flex max-w-104 min-w-0 flex-col gap-1">
      <p id={nameId} className="text-body-xs font-bold">
        {version.savedDay}
      </p>
      <OrderedTitles items={items} labelledBy={nameId} />
    </div>
  )
}
