import type { ReactElement } from "react"
import { useTranslation } from "react-i18next"

import type { Organisation } from "@/domain/roadmap/organisation"

import type { PageItem } from "../editing/page-items"
import {
  hasGroupedItems,
  type Positioned,
  type RoadmapItemGroups,
} from "../group-roadmap-items"
import type { ItemsView } from "../hooks/use-items-view"
import { ItemHistoryButton } from "../item-history/item-history-button"
import type { OpenItemHistory } from "../item-history/use-item-history-panel"
import { jumpTargetHeadingId } from "../placement-navigation/jump-targets"
import { CardGrid } from "./card-grid"
import { CompactItemRow } from "./compact-item-row"
import { CompactList } from "./compact-list"
import { RoadmapItemCard } from "./roadmap-item-card"
import { UnplacedItemsSection } from "./roadmap-items"
import { SectionHeadingRow } from "./section-heading-row"
import { StatusPanel } from "./status-panel"

export interface ReadOnlyRoadmapItemsProps {
  organisations: readonly Organisation[]
  /** Snapshot items grouped by placement (`groupPageItems` with no pending changes). */
  groups: RoadmapItemGroups<PageItem>
  view: ItemsView
  emptyTitle: string
  emptyDescription: string
  viewSwitch?: ReactElement | undefined
  onOpenItemHistory: OpenItemHistory
}

function ReadOnlyItemList({
  placed,
  organisations,
  view,
  labelledBy,
  onOpenItemHistory,
}: {
  placed: readonly Positioned<PageItem>[]
  organisations: readonly Organisation[]
  view: ItemsView
  labelledBy: string
  onOpenItemHistory: OpenItemHistory
}) {
  const historyOf = ({ shown: { id, title } }: PageItem) =>
    id === null ? undefined : (
      <ItemHistoryButton item={{ id, title }} onOpen={onOpenItemHistory} />
    )
  if (view === "compact") {
    return (
      <CompactList aria-labelledby={labelledBy}>
        {placed.map(({ item: pageItem }) => (
          <CompactItemRow
            key={pageItem.key}
            item={pageItem.shown}
            organisations={organisations}
            actions={() => historyOf(pageItem)}
          />
        ))}
      </CompactList>
    )
  }
  return (
    <CardGrid aria-labelledby={labelledBy}>
      {placed.map(({ item: pageItem }) => (
        <RoadmapItemCard
          key={pageItem.key}
          item={pageItem.shown}
          organisations={organisations}
          corner={historyOf(pageItem)}
        />
      ))}
    </CardGrid>
  )
}

/**
 * Strictly read-only roadmap items list for saved snapshots (`STY-229` S2): renders
 * `RoadmapItemCard` / `CompactItemRow` directly without subscribing to
 * `PendingChangesStore` or mounting any editing dialogs, quick-add controls or
 * `"Order changed"` overlays.
 */
export function ReadOnlyRoadmapItems({
  organisations,
  groups,
  view,
  emptyTitle,
  emptyDescription,
  viewSwitch,
  onOpenItemHistory,
}: ReadOnlyRoadmapItemsProps) {
  const { t } = useTranslation()
  const { unplaced, placements } = groups

  if (!hasGroupedItems(groups)) {
    return (
      <StatusPanel compact title={emptyTitle} description={emptyDescription} />
    )
  }

  const unplacedId = jumpTargetHeadingId("unplaced")

  return (
    <div className="flex flex-col gap-10">
      {unplaced.length > 0 && (
        <UnplacedItemsSection id={unplacedId} viewSwitch={viewSwitch}>
          <ReadOnlyItemList
            placed={unplaced}
            organisations={organisations}
            view={view}
            labelledBy={unplacedId}
            onOpenItemHistory={onOpenItemHistory}
          />
        </UnplacedItemsSection>
      )}
      {placements.map(({ placement, items: placed }, index) => {
        const id = jumpTargetHeadingId(placement)
        return (
          <div key={placement} className="flex flex-col gap-3">
            <SectionHeadingRow
              end={
                index === 0 && unplaced.length === 0 ? viewSwitch : undefined
              }
            >
              <h2
                id={id}
                tabIndex={-1}
                className="text-heading-m outline-none focus-visible:focus-ring"
              >
                {t(`roadmaps.items.placements.${placement}`)}
              </h2>
            </SectionHeadingRow>
            {placed.length === 0 ? (
              <p className="text-muted-foreground">
                {t("roadmaps.items.noneInPlacement")}
              </p>
            ) : (
              <ReadOnlyItemList
                placed={placed}
                organisations={organisations}
                view={view}
                labelledBy={id}
                onOpenItemHistory={onOpenItemHistory}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
