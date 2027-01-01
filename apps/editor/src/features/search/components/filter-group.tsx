import { ChevronDownIcon } from "lucide-react"
import { type ReactNode, useId } from "react"
import { useTranslation } from "react-i18next"

import { Checkbox } from "@/components/ui/checkbox"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"

import type { FilterKey } from "../filters"
import { ChoiceLabel, type ChoiceLabelProps } from "./choice-label"

/**
 * Keeps what has focus above the foot of the phone's screen (`FilterPanel`), which stays in
 * view over the end of the panel.
 */
const aboveFootClasses = "scroll-mb-24"

/** One filter: its name, which opens and closes it, over its choices. */
export function FilterGroup({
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
              className={cn(
                "flex min-h-10 w-full items-center gap-2 py-2 text-left font-bold outline-none focus-visible:focus-fill",
                aboveFootClasses,
              )}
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

/** A choice to tick, and how many items it would leave; `null` until that is known. */
export function Choice({
  checked,
  count,
  onToggle,
  ...choice
}: ChoiceLabelProps & {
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
        className={aboveFootClasses}
      />
      <span className="min-w-0 flex-1 pt-0.5 wrap-anywhere">
        <ChoiceLabel {...choice} />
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
