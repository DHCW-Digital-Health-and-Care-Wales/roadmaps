import { ListFilterIcon } from "lucide-react"
import { useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { SidePanel } from "@/components/layout/side-panel"
import { Button } from "@/components/ui/button"
import {
  DialogBody,
  DialogClose,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useLanguage } from "@/i18n"
import { DESKTOP_WIDTH, useMediaQuery } from "@/lib/use-media-query"

import { choicesOf } from "../choice-names"
import {
  FILTER_KEYS,
  type FilterKey,
  type Filters,
  isChosen,
  toggled,
} from "../filters"
import type { Counts } from "../narrow"
import type { Naming } from "./choice-label"
import { Choice, FilterGroup } from "./filter-group"
import { ShowAllButton } from "./show-all-button"

/** The filters open to begin with; any other opens where something in it is chosen. */
const OPEN_AT_FIRST: readonly FilterKey[] = ["in", "tag", "for"]

export interface FilterPanelProps {
  naming: Naming
  filters: Filters
  /** How many items each choice would leave; `null` until the items are read. */
  leaves: Counts | null
  /** How many items and roadmaps have each choice, whatever the filters. */
  all: Counts
  /** How many results there are; `null` while that isn't known, or none is asked for. */
  total: number | null
  onToggle: (key: FilterKey, id: string) => void
}

/**
 * Every filter and its choices, each with how many items it would leave (STY-322 S1): beside
 * the results where there is room, and on a phone or a tablet in a screen of its own, opened
 * by a button (S9). The results change behind that, and its foot, always in view, says how
 * many there are; the page's own live region says so aloud.
 */
export function FilterPanel({
  naming,
  filters,
  leaves,
  all,
  total,
  onToggle,
}: FilterPanelProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const beside = useMediaQuery(DESKTOP_WIDTH)
  const [onScreen, setOnScreen] = useState(false)
  const [opened, setOpened] = useState<Partial<Record<FilterKey, boolean>>>({})
  const [inFull, setInFull] = useState<Partial<Record<FilterKey, boolean>>>({})
  // The choices made or taken back here, which stay listed and in place.
  const [ticked, setTicked] = useState<Filters>({})
  const headingId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)

  const tick = (key: FilterKey, id: string) => {
    // Open still, though nothing in it may be chosen now.
    setOpened((before) => ({ ...before, [key]: true }))
    setTicked((before) =>
      isChosen(before, key, id) ? before : toggled(before, key, id),
    )
    onToggle(key, id)
  }
  const groups = (
    <div className="flex flex-col gap-3 text-body-xs">
      <p className="text-pretty text-muted-foreground">
        {t("search.filters.hint")}
      </p>
      <div className="divide-y border-y">
        {FILTER_KEYS.map((key) => {
          const chosen = filters[key] ?? []
          const { first, every } = choicesOf(
            key,
            naming.names[key],
            all[key],
            [...chosen, ...(ticked[key] ?? [])],
            language,
          )
          if (every.length === 0) return null
          return (
            <FilterGroup
              key={key}
              filterKey={key}
              open={
                opened[key] ??
                (OPEN_AT_FIRST.includes(key) || chosen.length > 0)
              }
              onOpenChange={(open) => {
                setOpened({ ...opened, [key]: open })
              }}
            >
              {(inFull[key] ? every : first).map((id) => (
                <Choice
                  key={id}
                  naming={naming}
                  filterKey={key}
                  id={id}
                  checked={isChosen(filters, key, id)}
                  count={leaves && (leaves[key].get(id) ?? 0)}
                  onToggle={() => {
                    tick(key, id)
                  }}
                />
              ))}
              {every.length > first.length && (
                <ShowAllButton
                  inFull={inFull[key] ?? false}
                  total={every.length}
                  of={t(`search.filters.keys.${key}`)}
                  onToggle={() => {
                    setInFull({ ...inFull, [key]: !inFull[key] })
                  }}
                />
              )}
            </FilterGroup>
          )
        })}
      </div>
    </div>
  )

  if (beside) {
    return (
      <section aria-labelledby={headingId}>
        <h2 id={headingId} className="mb-2 text-heading-m">
          {t("search.filters.title")}
        </h2>
        {groups}
      </section>
    )
  }
  return (
    <>
      <Button
        ref={buttonRef}
        variant="secondary"
        aria-haspopup="dialog"
        className="justify-self-start"
        onClick={() => {
          setOnScreen(true)
        }}
      >
        <ListFilterIcon data-icon="inline-start" aria-hidden="true" />
        {t("search.filters.title")}
      </Button>
      <SidePanel
        open={onScreen}
        onClose={() => {
          setOnScreen(false)
        }}
        initialFocus={titleRef}
        finalFocus={buttonRef}
      >
        <DialogHeader>
          <DialogTitle ref={titleRef} tabIndex={-1}>
            {t("search.filters.title")}
          </DialogTitle>
        </DialogHeader>
        <DialogBody>{groups}</DialogBody>
        <div className="sticky -bottom-6 -mx-6 -mb-6 border-t bg-popover px-6 py-4 pinned:static pinned:m-0 pinned:shrink-0">
          <DialogClose variant="default">
            {total === null
              ? t("search.filters.showAny")
              : t("search.filters.show", { count: total })}
          </DialogClose>
        </div>
      </SidePanel>
    </>
  )
}
