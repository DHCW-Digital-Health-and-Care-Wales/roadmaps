import { useTranslation } from "@/i18n"

import type { RoadmapGroup } from "../group-roadmaps"
import { type ShownContent, unmarked } from "../shown-content"
import { useContent } from "./use-content.svelte.ts"

/**
 * A group's name, as the roadmap list and the navigation show it: its family's in the
 * current language, marked where it is English in Welsh, or "No product family".
 */
export function useGroupName(): (group: RoadmapGroup) => ShownContent {
  const translation = useTranslation()
  const content = useContent()
  return ({ family }) =>
    family ? content(family) : unmarked(translation.t("roadmaps.noFamily"))
}
