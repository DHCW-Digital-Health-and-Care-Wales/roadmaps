import { ArrowUpDownIcon } from "lucide-react"
import { useId } from "react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import type { OrderChange } from "@/domain/roadmap/compare-versions"

import { ContentText } from "../components/content-text"
import { JumpTargetLabel } from "../placement-navigation/jump-target-label"
import { jumpTargetHeadingId } from "../placement-navigation/jump-targets"
import type { ComparedVersion } from "./compared-versions"
import type { MarkedUpPage } from "./marked-up"
import {
  MarkedUpItemCard,
  MarkedUpProductDetails,
  MarkedUpSameItemsPanel,
} from "./marked-up-card"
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
}: {
  page: MarkedUpPage
  from: ComparedVersion
  to: ComparedVersion
  panels: SamePanels
}) {
  return (
    <div className="@container flex w-full max-w-184 flex-col gap-7">
      <MarkedUpProductDetails productDetails={productDetails} panels={panels} />
      {sections.map(({ placement, count, order, parts }) => {
        const headingId = jumpTargetHeadingId(placement)
        return (
          <section
            key={placement}
            aria-labelledby={headingId}
            className="flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2
                id={headingId}
                className="inline-flex items-center gap-2 text-heading-m"
              >
                <JumpTargetLabel
                  summary={{ target: placement, count, pending: false }}
                />
              </h2>
              {order && <OrderChangedLabel />}
            </div>
            {order && <BothOrders order={order} from={from} to={to} />}
            <div className="flex flex-col gap-4">
              {parts.map((part) =>
                part.kind === "card" ? (
                  <MarkedUpItemCard
                    key={keyOf(part.entry)}
                    card={part}
                    panels={panels}
                  />
                ) : (
                  <MarkedUpSameItemsPanel
                    key={part.panelId}
                    part={part}
                    panels={panels}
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

function keyOf(
  entry: Extract<
    MarkedUpPage["sections"][number]["parts"][number],
    { kind: "card" }
  >["entry"],
): string {
  return entry.kind === "changed" ? entry.after.id : entry.item.id
}

function OrderChangedLabel() {
  const { t } = useTranslation()
  return (
    <Badge variant="info">
      <ArrowUpDownIcon aria-hidden="true" />
      {t("roadmaps.edit.order.changed")}
    </Badge>
  )
}

/** The items both versions have in one place, in each version's order (S3). */
function BothOrders({
  order,
  from,
  to,
}: {
  order: OrderChange
  from: ComparedVersion
  to: ComparedVersion
}) {
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-3 @lg:grid-cols-2">
      <OneOrder version={from} items={order.before} />
      <OneOrder version={to} items={order.after} />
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
    <div className="flex min-w-0 flex-col gap-1 text-body-xs">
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
