import { ChevronDownIcon } from "lucide-react"
import { type ReactNode, useId } from "react"
import { useTranslation } from "react-i18next"

import { textLinkClasses } from "@/components/layout/text-link-classes"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { useLanguage } from "@/i18n"
import { cn } from "@/lib/utils"

import { choicesOf } from "../filter-names"
import { FILTER_KEYS, type FilterKey, type Filters, isChosen } from "../filters"
import type { Counts } from "../narrow"
import type { FilterPanelState } from "../use-filter-panel"
import { FilterName, type Naming } from "./filter-name"

export interface FilterPanelProps {
  panel: FilterPanelState
  naming: Naming
  filters: Filters
  /** How many items each choice would leave; `null` until the items are read. */
  leaves: Counts | null
  /** How many items have each choice, whatever the filters. */
  all: Counts
  onToggle: (key: FilterKey, id: string) => void
}

/** Every filter and its choices, each with how many items it would leave (STY-322 S1). */
export function FilterPanel({
  panel,
  naming,
  filters,
  leaves,
  all,
  onToggle,
}: FilterPanelProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  return (
    <div className="flex flex-col gap-3 text-body-xs">
      <p className="text-pretty text-muted-foreground">
        {t("search.filters.hint")}
      </p>
      <div className="divide-y border-y">
        {FILTER_KEYS.map((key) => {
          const { first, every } = choicesOf(
            key,
            naming.names[key],
            all[key],
            [...(filters[key] ?? []), ...(panel.ticked[key] ?? [])],
            language,
          )
          const inFull = panel.isListedInFull(key)
          return (
            every.length > 0 && (
              <FilterGroup
                key={key}
                filterKey={key}
                open={panel.isOpen(key, filters)}
                onOpenChange={(open) => {
                  panel.setOpen(key, open)
                }}
              >
                {(inFull ? every : first).map((id) => (
                  <Choice
                    key={id}
                    naming={naming}
                    filterKey={key}
                    id={id}
                    checked={isChosen(filters, key, id)}
                    count={leaves && (leaves[key].get(id) ?? 0)}
                    onToggle={() => {
                      panel.noteTicked(key, id)
                      onToggle(key, id)
                    }}
                  />
                ))}
                {every.length > first.length && (
                  <button
                    type="button"
                    onClick={() => {
                      panel.toggleListedInFull(key)
                    }}
                    className={cn(textLinkClasses, "min-h-8 self-start")}
                  >
                    {inFull
                      ? t("roadmaps.linkList.showFewer")
                      : t("roadmaps.linkList.showAll", {
                          total: every.length,
                        })}{" "}
                    <span className="sr-only">
                      {t(`search.filters.keys.${key}`)}
                    </span>
                  </button>
                )}
              </FilterGroup>
            )
          )
        })}
      </div>
    </div>
  )
}

/** One filter: its name, which opens and closes it, over its choices. */
function FilterGroup({
  filterKey,
  open,
  onOpenChange,
  children,
}: {
  filterKey: FilterKey
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const id = useId()
  const note = filterKey === "is" ? t("search.filters.statesNote") : null
  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <h3 id={`${id}-name`}>
        <CollapsibleTrigger
          render={
            <button
              type="button"
              className="flex min-h-10 w-full scroll-mb-24 items-center gap-2 py-2 text-left font-bold outline-none focus-visible:focus-fill"
            />
          }
        >
          <span className="min-w-0 flex-1">
            {t(`search.filters.keys.${filterKey}`)}
          </span>
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 transition-transform",
              open && "rotate-180",
            )}
          />
        </CollapsibleTrigger>
      </h3>
      <CollapsibleContent>
        <div
          role="group"
          aria-labelledby={`${id}-name`}
          aria-describedby={note === null ? undefined : `${id}-note`}
          className="flex flex-col pb-3"
        >
          {note !== null && (
            <p id={`${id}-note`} className="pb-1 text-muted-foreground">
              {note}
            </p>
          )}
          {children}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

function Choice({
  naming,
  filterKey,
  id,
  checked,
  count,
  onToggle,
}: {
  naming: Naming
  filterKey: FilterKey
  id: string
  checked: boolean
  count: number | null
  onToggle: () => void
}) {
  const { t, i18n } = useTranslation()
  return (
    <label className="flex cursor-pointer items-start gap-2 py-1">
      <Checkbox
        size="sm"
        checked={checked}
        onCheckedChange={onToggle}
        className="scroll-mb-24"
      />
      <span className="min-w-0 flex-1 pt-0.5 wrap-anywhere">
        <FilterName naming={naming} filterKey={filterKey} id={id} />
      </span>{" "}
      {count !== null && (
        <span className="pt-0.5 text-muted-foreground tabular-nums">
          <span aria-hidden="true">{count.toLocaleString(i18n.language)}</span>
          <span className="sr-only">
            {t("search.filters.items", { count })}
          </span>
        </span>
      )}
    </label>
  )
}
