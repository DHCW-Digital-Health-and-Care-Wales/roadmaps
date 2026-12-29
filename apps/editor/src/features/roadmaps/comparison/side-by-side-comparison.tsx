import { useId } from "react"
import { useTranslation } from "react-i18next"

import type { OrderChange } from "@/domain/roadmap/compare-versions"
import { cn } from "@/lib/utils"

import type { OpenHistory } from "../history/use-history-panel"
import { JumpTargetLabel } from "../placement-navigation/jump-target-label"
import { jumpTargetHeadingId } from "../placement-navigation/jump-targets"
import type { BeforeAndAfterPage } from "./before-and-after"
import type { ComparedVersion } from "./compared-versions"
import { itemOf, type MarkedUpPage } from "./marked-up"
import { OrderChangedLabel, OrderedTitles } from "./order-change"
import { SameItemsPanel, SameProductDetailsPanel } from "./same-panel"
import { ItemRow, MovedAwayRow, ProductDetailsRow } from "./side-by-side-row"
import type { ChangeJump } from "./use-change-jump"
import type { SamePanels } from "./use-same-panels"
import { VersionKindBadge } from "./version-kind-badge"
import type { VersionSide } from "./version-side"

const SIDES = ["older", "newer"] as const

/** A place has one heading for its two names: the newer version's, which has its changes. */
const HEADINGS = { older: "p", newer: "h2" } as const

/**
 * **Before and after**: the older version on a sheet at the left and the newer on one at
 * the right, a row to each change, with what is the same folded away across both
 * (STY-280 S2, S3). It needs room for two cards (`useComparisonView`).
 */
export function SideBySideComparison({
  page: { sections },
  productDetails: { entry, same },
  from,
  to,
  panels,
  jump,
  onOpenHistory,
}: {
  page: BeforeAndAfterPage
  productDetails: MarkedUpPage["productDetails"]
  from: ComparedVersion
  to: ComparedVersion
  panels: SamePanels
  jump: ChangeJump
  onOpenHistory: OpenHistory
}) {
  const id = useId()
  const versions = { older: from, newer: to }
  /** The DOM id of each version's date, which heads its sheet and names its lists. */
  const dateIds = { older: `${id}-older`, newer: `${id}-newer` }
  return (
    <div className="relative">
      {/* The two sheets, behind the rows across them. The browser would hold the page still by
          them, not by what is read, as panels above open and close. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 grid grid-cols-2 gap-x-5 [overflow-anchor:none]"
      >
        <div className="border border-t-3 border-t-snapshot-frame" />
        <div className="border border-t-3 border-t-primary" />
      </div>
      <div className="relative flex flex-col gap-6 px-4 pb-7">
        <div className="-mx-4 grid grid-cols-2 gap-x-5">
          {SIDES.map((side) => (
            <SheetHead
              key={side}
              side={side}
              version={versions[side]}
              dateId={dateIds[side]}
            />
          ))}
        </div>
        {entry.edited ? (
          <ProductDetailsRow
            entry={entry}
            jump={jump}
            onOpenHistory={onOpenHistory}
          />
        ) : (
          same && (
            <SameProductDetailsPanel
              same={same}
              panels={panels}
              onOpenHistory={onOpenHistory}
            />
          )
        )}
        {sections.map(({ placement, order, counts, parts, movedAway }) => (
          <section
            key={placement}
            aria-labelledby={`comparison-${jumpTargetHeadingId(placement)}`}
            className="flex flex-col gap-4"
          >
            <PlacementRow
              placement={placement}
              counts={counts}
              order={order}
              dateIds={dateIds}
              jump={jump}
            />
            {parts.map((part) =>
              part.kind === "card" ? (
                <ItemRow
                  key={itemOf(part.entry).id}
                  card={part}
                  jump={jump}
                  onOpenHistory={onOpenHistory}
                />
              ) : (
                <SameItemsPanel
                  key={part.panelId}
                  part={part}
                  panels={panels}
                  onOpenHistory={onOpenHistory}
                />
              ),
            )}
            {movedAway.map((moved) => (
              <MovedAwayRow key={moved.after.id} entry={moved} />
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}

/** Which version a sheet is of, and when it was saved. */
function SheetHead({
  side,
  version: { savedDay, kind },
  dateId,
}: {
  side: VersionSide
  version: ComparedVersion
  dateId: string
}) {
  const { t } = useTranslation()
  return (
    <div className="flex min-w-0 flex-col gap-1 border-b-2 border-dotted border-input px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body-xs font-bold text-muted-foreground">
          {t(`roadmaps.comparison.sides.${side}`)}
        </span>
        <VersionKindBadge kind={kind} />
      </div>
      <p id={dateId} className="text-heading-s">
        {savedDay}
      </p>
    </div>
  )
}

/** A horizon or section on each sheet, with each version's order where that changed. */
function PlacementRow({
  placement,
  counts,
  order,
  dateIds,
  jump,
}: Pick<
  BeforeAndAfterPage["sections"][number],
  "placement" | "counts" | "order"
> & {
  dateIds: Readonly<Record<VersionSide, string>>
  jump: ChangeJump
}) {
  const { t } = useTranslation()
  const headingId = `comparison-${jumpTargetHeadingId(placement)}`
  const labelId = useId()
  const orders: Record<VersionSide, OrderChange["before"]> | null = order && {
    older: order.before,
    newer: order.after,
  }
  const target = order && {
    role: "group",
    "aria-labelledby": `${headingId} ${labelId}`,
    ...jump.targetProps(order),
  }
  return (
    <div
      {...target}
      // Room between the words and the outline of a change gone to.
      className={cn(
        "-m-2 grid grid-cols-2 gap-x-13 gap-y-2 p-2",
        target?.className,
      )}
    >
      {SIDES.map((side) => {
        const Heading = HEADINGS[side]
        return (
          <div
            key={side}
            role="group"
            aria-label={t(`roadmaps.comparison.sides.${side}`)}
            // The two orders start level, however each heading and its label wrap.
            className={cn(
              "min-w-0",
              order && "row-span-2 grid grid-cols-1 grid-rows-subgrid",
            )}
          >
            <div className="flex flex-wrap content-start items-center gap-x-3 gap-y-1.5">
              <Heading
                id={side === "newer" ? headingId : undefined}
                className="inline-flex items-center gap-2 text-heading-s"
              >
                <JumpTargetLabel
                  summary={{
                    target: placement,
                    count: counts[side],
                    pending: false,
                  }}
                />
              </Heading>
              {order && (
                <OrderChangedLabel
                  id={side === "newer" ? labelId : undefined}
                />
              )}
            </div>
            {orders && (
              <OrderedTitles items={orders[side]} labelledBy={dateIds[side]} />
            )}
          </div>
        )
      })}
    </div>
  )
}
