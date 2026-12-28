import type { TFunction } from "i18next"

import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"

import { jumpTargetName } from "../placement-navigation/jump-targets"
import { PART_SEPARATOR } from "../shown-content"
import type { Briefing } from "./briefing"

const AREAS = {
  "recently-delivered": "delivered",
  now: "horizons",
  next: "horizons",
  later: "horizons",
  "delivered-this-year": "delivered",
  "not-doing": "not-doing",
} as const satisfies Record<RoadmapPlacement, string>

/** Which part of a roadmap a place is in: the horizons, the delivered work or Not doing. */
function areaOf(placement: RoadmapPlacement) {
  return AREAS[placement]
}

/** What is said of one kind of change, after what is said so far. */
type Clause = (position: "first" | "next" | "last", before: string) => string

/**
 * How much changed, in a sentence or two (STY-279 S1): "6 items moved (1 to Not doing), 1
 * added and the product details edited. 5 of the moved items were also edited." An item
 * both moved and edited is counted among the moved alone.
 */
export function briefingLine(briefing: Briefing, t: TFunction): string {
  const { moved, added, removed, edited, productDetails, orders } = briefing
  const editedOnly = edited.filter((item) => !item.moved)
  const clauses: Clause[] = []
  if (moved.length > 0) {
    // Nothing is ever said before it.
    clauses.push(() =>
      withCrossings(
        t("roadmaps.comparison.briefing.line.moved", { count: moved.length }),
        moved.length,
        moved.flatMap(({ before, after }) => {
          const to = areaOf(after.placement)
          if (to === areaOf(before.placement)) return []
          return to === "horizons"
            ? t("roadmaps.comparison.briefing.crossings.movedFrom", {
                place: jumpTargetName(before.placement, t),
              })
            : t("roadmaps.comparison.briefing.crossings.movedTo", {
                place: jumpTargetName(after.placement, t),
              })
        }),
        t,
      ),
    )
  }
  if (added.length > 0) {
    clauses.push((position, before) =>
      withCrossings(
        t(`roadmaps.comparison.briefing.line.added.${position}`, {
          count: added.length,
          before,
        }),
        added.length,
        added.flatMap(({ item: { placement } }) =>
          areaOf(placement) === "horizons"
            ? []
            : t("roadmaps.comparison.briefing.crossings.addedTo", {
                place: jumpTargetName(placement, t),
              }),
        ),
        t,
      ),
    )
  }
  if (removed.length > 0) {
    clauses.push((position, before) =>
      t(`roadmaps.comparison.briefing.line.removed.${position}`, {
        count: removed.length,
        before,
      }),
    )
  }
  if (editedOnly.length > 0) {
    clauses.push((position, before) =>
      t(`roadmaps.comparison.briefing.line.edited.${position}`, {
        count: editedOnly.length,
        before,
      }),
    )
  }
  if (productDetails) {
    clauses.push((position, before) =>
      t(`roadmaps.comparison.briefing.line.productDetails.${position}`, {
        before,
      }),
    )
  }
  if (orders.length > 0) {
    const places = listOfPlaces(
      orders.map(({ placement }) => placement),
      t,
    )
    clauses.push((position, before) =>
      position === "first"
        ? t("roadmaps.comparison.briefing.line.order.first", { places })
        : t("roadmaps.comparison.briefing.line.order.last", { places, before }),
    )
  }

  const changes = clauses.reduce(
    (before, clause, at) =>
      clause(
        at === 0 ? "first" : at === clauses.length - 1 ? "last" : "next",
        before,
      ),
    "",
  )
  const line = t("roadmaps.comparison.briefing.line.end", { changes })
  const also = moved.filter((item) => item.edited).length
  const all = also > 0 ? `${line} ${alsoEdited(also, moved.length, t)}` : line
  // A number stays on one line with the word after it.
  return all.replace(/(\d) /g, "$1\u00a0")
}

/** `changes`, then where those of its `total` items that crossed between areas went. */
function withCrossings(
  changes: string,
  total: number,
  crossings: readonly string[],
  t: TFunction,
): string {
  if (crossings.length === 0) return changes
  const counts = new Map<string, number>()
  for (const place of crossings) {
    counts.set(place, (counts.get(place) ?? 0) + 1)
  }
  const places = [...counts].map(([place, count]) =>
    total === 1
      ? place
      : t("roadmaps.comparison.briefing.crossings.some", { count, place }),
  )
  return t("roadmaps.comparison.briefing.crossings.all", {
    changes,
    places: places.join(PART_SEPARATOR),
  })
}

function listOfPlaces(
  placements: readonly RoadmapPlacement[],
  t: TFunction,
): string {
  const last = placements.at(-1)
  if (last === undefined) return ""
  if (placements.length === 1) return jumpTargetName(last, t)
  return t(`roadmaps.comparison.briefing.line.andPlace.${last}`, {
    place: jumpTargetName(last, t),
    places: placements
      .slice(0, -1)
      .map((placement) => jumpTargetName(placement, t))
      .join(PART_SEPARATOR),
  })
}

function alsoEdited(count: number, moved: number, t: TFunction): string {
  if (count < moved) {
    return t("roadmaps.comparison.briefing.alsoEdited.some", { count })
  }
  if (count === 1) return t("roadmaps.comparison.briefing.alsoEdited.one")
  if (count === 2) return t("roadmaps.comparison.briefing.alsoEdited.both")
  return t("roadmaps.comparison.briefing.alsoEdited.all", { count })
}
