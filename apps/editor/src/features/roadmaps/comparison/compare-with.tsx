import { useNavigate } from "@tanstack/react-router"
import {
  CheckIcon,
  ChevronDownIcon,
  GitCompareIcon,
  HistoryIcon,
  XIcon,
} from "lucide-react"
import { type ReactNode, useRef } from "react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import { useMenuChoice } from "@/lib/use-menu-choice"

import { SnapshotHistoryPanel } from "../components/snapshot-history-panel"
import { formatSnapshotAuthor } from "../format-snapshot-author"
import {
  formatSnapshotTime,
  snapshotTimePrecisions,
} from "../format-snapshot-time"
import type { RefetchRoadmap } from "../hooks/roadmap-queries"
import { useSnapshotHistoryPanel } from "../hooks/use-snapshot-history-panel"
import type {
  ComparisonLinkTo,
  ComparisonStop,
} from "../navigation/workspace-links"
import { useComparisonOffers } from "./use-comparison-offers"

export interface CompareWithProps {
  tenantSlug: string
  roadmap: Roadmap
  roadmapUpdatedAt: number
  /**
   * Reads the roadmap again with the versions to choose from, so the comparison chosen
   * agrees with them on which is public (STY-286 S2).
   */
  refetchRoadmap: RefetchRoadmap
  /** The version kept: the one open, or the one the comparison was started from. */
  kept: RoadmapSnapshotDetail
  /** The version it is compared with already, if it is. */
  shownId?: string | undefined
  comparisonLinkTo: ComparisonLinkTo
  /** Where **Stop comparing** goes, on a comparison that offers it. */
  stop?: ComparisonStop | undefined
}

/** **Another version…**, among the IDs of the versions offered. */
const ANOTHER = Symbol("another version")

/** A version by its ID, **Another version…**, or the page to go back to. */
type Chosen = string | typeof ANOTHER | ComparisonStop

/**
 * **Compare with…**, on a saved version and on a comparison: a menu of the most useful
 * versions to compare `kept` with (STY-286 S1), then **Another version…**, which chooses
 * from Version history (S10), and **Stop comparing** where `stop` is given (STY-303 S7).
 * A choice waits for the menu to close, so what it opens can take focus and give it back
 * here.
 */
export function CompareWith({
  tenantSlug,
  roadmap,
  roadmapUpdatedAt,
  refetchRoadmap,
  kept,
  shownId,
  comparisonLinkTo,
  stop,
}: CompareWithProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const picker = useSnapshotHistoryPanel(tenantSlug, roadmap.id, true)
  const { choose, onOpenChangeComplete } = useMenuChoice((chosen: Chosen) => {
    if (chosen === ANOTHER) picker.open(triggerRef.current)
    else if (typeof chosen === "string") void navigate(comparisonLinkTo(chosen))
    else void navigate(chosen)
  })

  return (
    <>
      <DropdownMenu onOpenChangeComplete={onOpenChangeComplete}>
        <DropdownMenuTrigger
          ref={triggerRef}
          render={<Button variant="secondary" size="sm" wrap />}
        >
          <GitCompareIcon data-icon="inline-start" aria-hidden="true" />
          {t("roadmaps.comparison.compareWith.trigger")}
          <ChevronDownIcon data-icon="inline-end" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-80 max-w-(--available-width)"
        >
          <Choices
            roadmap={roadmap}
            kept={kept}
            shownId={shownId}
            refetchRoadmap={refetchRoadmap}
            onChoose={choose}
          />
          {stop && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  choose(stop)
                }}
              >
                <XIcon aria-hidden="true" />
                {t("roadmaps.comparison.stop")}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {picker.shown && (
        <SnapshotHistoryPanel
          tenantSlug={tenantSlug}
          roadmap={roadmap}
          roadmapTitle={kept.roadmap.title}
          roadmapUpdatedAt={roadmapUpdatedAt}
          filter={picker.filter}
          onChangeFilter={picker.setFilter}
          currentSnapshot={kept}
          comparisonLinkTo={comparisonLinkTo}
          onSelectSnapshot={(snapshotId) => {
            // Choosing the version already shown goes nowhere, so focus comes back.
            if (snapshotId === shownId) picker.close()
            else picker.navigateAway()
          }}
          onClose={picker.close}
          onReopenRefresh={() => {
            void refetchRoadmap()
          }}
          finalFocus={picker.finalFocus}
        />
      )}
    </>
  )
}

/** The menu's items, mounted while it is open, so that opening it reads them afresh. */
function Choices({
  roadmap,
  kept,
  shownId,
  refetchRoadmap,
  onChoose,
}: Pick<CompareWithProps, "roadmap" | "kept" | "shownId" | "refetchRoadmap"> & {
  onChoose: (chosen: Chosen) => void
}) {
  const { t } = useTranslation()
  const read = useComparisonOffers(roadmap, kept, refetchRoadmap)
  const offers = read.status === "loaded" ? read.offers : []
  const precisions = snapshotTimePrecisions([
    kept,
    ...offers.map(({ version }) => version),
  ])
  const savedTime = ({
    id,
    createdAt,
  }: Pick<typeof kept, "id" | "createdAt">) =>
    formatSnapshotTime(createdAt, t, precisions.get(id)) ?? createdAt
  const message =
    read.status !== "loaded"
      ? read.status
      : offers.length === 0
        ? "none"
        : undefined

  return (
    <>
      <DropdownMenuGroup>
        {message !== "none" && (
          <DropdownMenuLabel>
            {t("roadmaps.comparison.compareWith.heading", {
              date: savedTime(kept),
            })}
          </DropdownMenuLabel>
        )}
        {/* Keyed by place, so focus on what stands in for the first stays there. */}
        {message
          ? [
              <Choice key={0}>
                {t(`roadmaps.comparison.compareWith.${message}`)}
              </Choice>,
            ]
          : offers.map(({ reason, version, isPublic }, at) => (
              <Choice
                // eslint-disable-next-line @eslint-react/no-array-index-key -- See above.
                key={at}
                shown={version.id === shownId}
                onChoose={() => {
                  onChoose(version.id)
                }}
              >
                <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                  <span className="font-bold">
                    {t(`roadmaps.comparison.compareWith.${reason}`)}
                  </span>
                  <span className="max-w-full wrap-anywhere">
                    {t("roadmaps.comparison.compareWith.savedBy", {
                      date: savedTime(version),
                      author: formatSnapshotAuthor(version.author, t),
                    })}
                  </span>
                  {reason === "before" && isPublic && (
                    <Badge variant="success">
                      {t("roadmaps.snapshots.kind.published")}
                    </Badge>
                  )}
                </span>
              </Choice>
            ))}
      </DropdownMenuGroup>
      {(read.status === "failed" ||
        (read.status === "loaded" && read.hasMore)) && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => {
              onChoose(ANOTHER)
            }}
          >
            <HistoryIcon aria-hidden="true" />
            {t("roadmaps.comparison.compareWith.another")}
          </DropdownMenuItem>
        </>
      )}
    </>
  )
}

/**
 * A version to choose, or, without `onChoose`, a message. That is not `aria-disabled`, which
 * the menu passes over as it opens: focus starts there, so it is heard.
 */
function Choice({
  shown = false,
  onChoose,
  children,
}: {
  shown?: boolean
  onChoose?: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <DropdownMenuItem
      aria-current={shown || undefined}
      closeOnClick={onChoose !== undefined}
      onClick={onChoose}
    >
      {children}
      {shown && (
        <span className="inline-flex shrink-0 items-center gap-1 font-bold">
          <CheckIcon aria-hidden="true" />
          {t("roadmaps.comparison.compareWith.shown")}
        </span>
      )}
    </DropdownMenuItem>
  )
}
