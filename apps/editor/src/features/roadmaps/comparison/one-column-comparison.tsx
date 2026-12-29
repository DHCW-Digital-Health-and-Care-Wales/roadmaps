import { Fragment, type ReactNode } from "react"

import type { OpenHistory } from "../history/use-history-panel"
import { JumpTargetLabel } from "../placement-navigation/jump-target-label"
import { jumpTargetHeadingId } from "../placement-navigation/jump-targets"
import type { ComparedVersion } from "./compared-versions"
import { itemOf, type MarkedUpCard, type MarkedUpPage } from "./marked-up"
import { OrderChanged } from "./order-change"
import { SameItemsPanel, SameProductDetailsPanel } from "./same-panel"
import type { ChangeJump } from "./use-change-jump"
import type { SamePanels } from "./use-same-panels"

/** What a comparison in one column takes, whichever cards it is drawn with. */
export interface OneColumnProps {
  page: MarkedUpPage
  from: ComparedVersion
  to: ComparedVersion
  panels: SamePanels
  jump: ChangeJump
  onOpenHistory: OpenHistory
}

/**
 * The roadmap once, in the newer version's order, with a card to each change and what is
 * the same folded away (STY-278 S3, S5).
 */
export function OneColumnComparison({
  page: { productDetails, sections },
  from,
  to,
  panels,
  jump,
  onOpenHistory,
  detailsCard,
  cardOf,
}: OneColumnProps & {
  /** The product details, shown where any of them differ. */
  detailsCard: ReactNode
  /** An item that differs. */
  cardOf: (card: MarkedUpCard) => ReactNode
}) {
  return (
    <div className="@container flex w-full max-w-184 flex-col gap-7">
      {productDetails.entry.edited
        ? detailsCard
        : productDetails.same && (
            <SameProductDetailsPanel
              same={productDetails.same}
              panels={panels}
              onOpenHistory={onOpenHistory}
            />
          )}
      {sections.map(({ placement, count, order, parts }) => {
        const headingId = `comparison-${jumpTargetHeadingId(placement)}`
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
                  <Fragment key={itemOf(part.entry).id}>
                    {cardOf(part)}
                  </Fragment>
                ) : (
                  <SameItemsPanel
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
