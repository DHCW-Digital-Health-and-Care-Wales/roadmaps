import { SearchIcon, XIcon } from "lucide-react"
import { useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Empty, EmptyContent, EmptyDescription } from "@/components/ui/empty"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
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
  const filterRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState("")
  const clear = () => {
    setQuery("")
    filterRef.current?.focus()
  }
  const groups = groupRoadmaps(roadmaps, language)
  const filters = roadmaps.length >= FILTER_FROM
  const key = filters ? searchKey(query) : ""
  const shown = narrowGroups(groups, key, language)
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
        <Empty>
          <EmptyDescription>
            {t("members.manage.roadmaps.none")}
          </EmptyDescription>
        </Empty>
      ) : filters ? (
        <>
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <Label htmlFor={`${id}-filter`} size="sm">
                {t("members.manage.roadmaps.filter")}
              </Label>
              <span className="text-body-xs text-muted-foreground">
                {t("members.manage.roadmaps.count", { count: roadmaps.length })}
              </span>
            </div>
            <InputGroup>
              <InputGroupAddon align="inline-start">
                <SearchIcon aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                ref={filterRef}
                id={`${id}-filter`}
                type="search"
                autoComplete="off"
                spellCheck={false}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                }}
                onKeyDown={(event) => {
                  // With text, Escape empties the filter; in an empty one it closes the panel.
                  if (event.key !== "Escape" || query === "") return
                  event.preventDefault()
                  event.stopPropagation()
                  clear()
                }}
              />
              {query !== "" && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton onClick={clear}>
                    <XIcon aria-hidden="true" />
                    <span className="sr-only">
                      {t("members.manage.roadmaps.clearFilter")}
                    </span>
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>
          </div>
          <p role="status" className="text-body-xs text-muted-foreground">
            {key !== "" &&
              t("members.manage.roadmaps.showing", {
                shown: shownCount,
                total: roadmaps.length,
              })}
          </p>
          {shownCount === 0 ? (
            <Empty>
              <EmptyDescription className="wrap-anywhere">
                {t("members.manage.roadmaps.noMatch", { query: query.trim() })}
              </EmptyDescription>
              <EmptyContent>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={clear}
                >
                  {t("members.manage.roadmaps.clearFilter")}
                </Button>
              </EmptyContent>
            </Empty>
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
