import { useId, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Empty, EmptyDescription } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  groupRoadmaps,
  namesFamilies,
  type RoadmapGroup,
} from "@/features/roadmaps/group-roadmaps"
import { useContent } from "@/features/roadmaps/hooks/use-content"
import { useGroupName } from "@/features/roadmaps/hooks/use-group-name"
import {
  narrowGroups,
  searchKey,
} from "@/features/roadmaps/navigation/narrow-roadmaps"
import { useLanguage } from "@/i18n"

/** From how many roadmaps the checklist filters and scrolls (STY-169 D9). */
const FILTER_FROM = 8

export interface AssignedRoadmapsChecklistProps {
  /** The tenant's roadmaps. */
  roadmaps: readonly Roadmap[]
  /** Whether a roadmap shows ticked. */
  isSelected: (roadmap: Roadmap) => boolean
  /** How many of `roadmaps` show ticked, whether a filter hides them or not. */
  selected: number
  onToggle: (roadmap: Roadmap, checked: boolean) => void
  /** The member's name, or `null` for the signed-in person's own. */
  name: string | null
  disabled: boolean
}

/**
 * The roadmaps a member leads, as checkboxes grouped by family as the roadmaps page
 * groups them (STY-169 D9, `1B2`): from eight roadmaps, with a filter above a bounded,
 * scrolling list (`1B4`), whose ticked roadmaps stay chosen while it hides them. A
 * tenant with no roadmaps says so.
 */
export function AssignedRoadmapsChecklist({
  roadmaps,
  isSelected,
  selected,
  onToggle,
  name,
  disabled,
}: AssignedRoadmapsChecklistProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const id = useId()
  const [query, setQuery] = useState("")
  const groups = useMemo(
    () => groupRoadmaps(roadmaps, language),
    [roadmaps, language],
  )
  const filters = roadmaps.length >= FILTER_FROM
  const key = filters ? searchKey(query) : ""
  const shown = useMemo(
    () => narrowGroups(groups, key, language),
    [groups, key, language],
  )
  const shownCount = shown.reduce(
    (count, group) => count + group.roadmaps.length,
    0,
  )
  const named = namesFamilies(groups)
  const list = (
    <RoadmapChecks
      groups={shown}
      named={named}
      isSelected={isSelected}
      onToggle={onToggle}
      disabled={disabled}
    />
  )

  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id={`${id}-heading`} className="font-bold">
          {t("members.manage.roadmaps.heading", { selected })}
        </h3>
        {roadmaps.length > 0 && (
          <p className="text-body-xs text-muted-foreground">
            {name === null
              ? t("members.manage.roadmaps.hintSelf")
              : t("members.manage.roadmaps.hint", { name })}
          </p>
        )}
      </div>
      {roadmaps.length === 0 ? (
        <Empty className="border border-solid p-4">
          <EmptyDescription>
            {t("members.manage.roadmaps.none")}
          </EmptyDescription>
        </Empty>
      ) : filters ? (
        <>
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <Label htmlFor={`${id}-filter`}>
                {t("members.manage.roadmaps.filter")}
              </Label>
              <span className="text-body-xs text-muted-foreground">
                {t("members.manage.roadmaps.count", { count: roadmaps.length })}
              </span>
            </div>
            <Input
              id={`${id}-filter`}
              type="search"
              autoComplete="off"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
              }}
            />
          </div>
          <p role="status" className="text-body-xs text-muted-foreground">
            {key !== "" &&
              shownCount > 0 &&
              t("members.manage.roadmaps.showing", {
                shown: shownCount,
                total: roadmaps.length,
              })}
          </p>
          {shownCount === 0 ? (
            <div className="flex flex-col items-start gap-2 border p-4">
              <p className="wrap-anywhere">
                {t("members.manage.roadmaps.noMatch", { query: query.trim() })}
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuery("")
                }}
              >
                {t("members.manage.roadmaps.clearFilter")}
              </Button>
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto border p-3">{list}</div>
          )}
        </>
      ) : (
        list
      )}
    </section>
  )
}

/** Each family's roadmaps as checkboxes under its name, or one list with no families. */
function RoadmapChecks({
  groups,
  named,
  isSelected,
  onToggle,
  disabled,
}: {
  groups: readonly RoadmapGroup[]
  named: boolean
} & Pick<
  AssignedRoadmapsChecklistProps,
  "isSelected" | "onToggle" | "disabled"
>) {
  const groupName = useGroupName()
  const content = useContent()
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => {
        const family = groupName(group)
        return (
          <fieldset
            key={group.key}
            disabled={disabled}
            className="flex min-w-0 flex-col gap-2"
          >
            {named && (
              <legend
                lang={family.lang}
                className="mb-2 text-body-xs font-bold text-muted-foreground"
              >
                {family.text}
              </legend>
            )}
            {group.roadmaps.map((roadmap) => {
              const title = content(roadmap.title)
              return (
                <label
                  key={roadmap.id}
                  className="flex w-fit min-w-0 cursor-pointer items-start gap-2 wrap-anywhere"
                >
                  <Checkbox
                    size="sm"
                    checked={isSelected(roadmap)}
                    disabled={disabled}
                    onCheckedChange={(checked) => {
                      onToggle(roadmap, checked)
                    }}
                  />
                  <span lang={title.lang} className="min-w-0">
                    {title.text}
                  </span>
                </label>
              )
            })}
          </fieldset>
        )
      })}
    </div>
  )
}
