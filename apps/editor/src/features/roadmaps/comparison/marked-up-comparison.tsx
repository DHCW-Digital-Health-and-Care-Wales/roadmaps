import { ArrowUpDownIcon } from "lucide-react"
import { type ReactNode, useId } from "react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import type { OrderChange } from "@/domain/roadmap/compare-versions"
import { cn } from "@/lib/utils"

import { ContentText } from "../components/content-text"
import type { OpenHistory } from "../history/use-history-panel"
import { JumpTargetLabel } from "../placement-navigation/jump-target-label"
import { jumpTargetHeadingId } from "../placement-navigation/jump-targets"
import type { ComparedVersion } from "./compared-versions"
import { itemOf, type MarkedUpPage } from "./marked-up"
import {
  MarkedUpItemCard,
  MarkedUpProductDetails,
  MarkedUpSameItemsPanel,
} from "./marked-up-card"
import type { ChangeJump } from "./use-change-jump"
import type { SamePanels } from "./use-same-panels"

/**
 * **Marked up**: the roadmap once, in its own order and one column, with changed words
 * marked where they sit and what is the same folded away (STY-278 S3 to S5).
 */
export function MarkedUpComparison({
  page: { productDetails, sections },
  from,
  to,
  panels,
  jump,
  onOpenHistory,
}: {
  page: MarkedUpPage
  from: ComparedVersion
  to: ComparedVersion
  panels: SamePanels
  jump: ChangeJump
  onOpenHistory: OpenHistory
}) {
  return (
    <div className="@container flex w-full max-w-184 flex-col gap-7">
      <MarkedUpProductDetails
        productDetails={productDetails}
        panels={panels}
        jump={jump}
        onOpenHistory={onOpenHistory}
      />
      {sections.map(({ placement, count, order, parts }) => {
        const headingId = jumpTargetHeadingId(placement)
        const heading = (
          <h2
            id={headingId}
            className="inline-flex items-center gap-2 text-heading-m"
          >
            <JumpTargetLabel
              summary={{ target: placement, count, pending: false }}
            />
          </h2>
        )
        return (
          <section
            key={placement}
            aria-labelledby={headingId}
            className="flex flex-col gap-3"
          >
            {order ? (
              <OrderChanged
                order={order}
                heading={heading}
                headingId={headingId}
                from={from}
                to={to}
                jump={jump}
              />
            ) : (
              heading
            )}
            <div className="flex flex-col gap-4">
              {parts.map((part) =>
                part.kind === "card" ? (
                  <MarkedUpItemCard
                    key={itemOf(part.entry).id}
                    card={part}
                    panels={panels}
                    jump={jump}
                    onOpenHistory={onOpenHistory}
                  />
                ) : (
                  <MarkedUpSameItemsPanel
                    key={part.panelId}
                    part={part}
                    panels={panels}
                    onOpenHistory={onOpenHistory}
                  />
                ),
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}

/** A place's heading over the items both versions have in it, in each version's order (S3). */
function OrderChanged({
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
  const { t } = useTranslation()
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
        <Badge id={labelId} variant="info">
          <ArrowUpDownIcon aria-hidden="true" />
          {t("roadmaps.edit.order.changed")}
        </Badge>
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
    <div className="flex max-w-104 min-w-0 flex-col gap-1 text-body-xs">
      <p id={nameId} className="font-bold">
        {version.savedDay}
      </p>
      <ol aria-labelledby={nameId} className="list-decimal pl-5">
        {items.map(({ id, title }) => (
          <li key={id} className="wrap-break-word">
            <ContentText value={title} />
          </li>
        ))}
      </ol>
    </div>
  )
}
