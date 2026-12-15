import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"

/**
 * The family and category lists a roadmap's family and category are chosen from
 * (ADR-013). Each is `null` when the data source has none, and `undefined` until read,
 * or when it couldn't be.
 */
export interface RoadmapLists {
  families: readonly Family[] | null | undefined
  categories: readonly Category[] | null | undefined
}
