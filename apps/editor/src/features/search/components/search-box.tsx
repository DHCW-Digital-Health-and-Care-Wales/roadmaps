import { SearchIcon, XIcon } from "lucide-react"
import { type ReactNode, type RefObject, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  Autocomplete,
  AutocompleteClear,
  AutocompleteContent,
  AutocompleteInput,
} from "@/components/ui/autocomplete"
import { InputGroupAddon } from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

import type { SearchOwner } from "../recent-searches"
import { MAX_SEARCH_LENGTH, wordsIn } from "../search-query"
import { searchShortcut } from "../search-shortcut"
import type { BoxRowsProps } from "./box-rows"
import { EmptyBoxRows } from "./empty-box-rows"
import { InstantResults } from "./instant-results"

export interface SearchBoxProps extends Pick<BoxRowsProps, "onChoose"> {
  owner: SearchOwner
  typed: string
  onTypedChange: (typed: string) => void
  /** Whether the list under it shows. */
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Enter was pressed with no row chosen. */
  onSearch: () => void
  ref: RefObject<HTMLInputElement | null>
}

/**
 * The box a search starts in, in the header, with its list hanging from it while it has
 * focus (STY-323). Escape puts the list away and keeps the words; a second empties the box.
 */
export function SearchBox({
  className,
  open,
  onOpenChange,
  ...props
}: SearchBoxProps & { className?: string }) {
  const placeRef = useRef<HTMLDivElement>(null)
  return (
    <div
      ref={placeRef}
      onBlur={({ currentTarget, relatedTarget }) => {
        // Leaving the window moves focus nowhere, and leaves the list as it is.
        if (relatedTarget && !currentTarget.contains(relatedTarget)) {
          onOpenChange(false)
        }
      }}
      className={cn("relative", className)}
    >
      <ListedBox
        {...props}
        open={open}
        onOpenChange={onOpenChange}
        onFocus={() => {
          onOpenChange(true)
        }}
        isOwn={(target) => placeRef.current?.contains(target) ?? false}
      />
    </div>
  )
}

/**
 * The box and its list, in the form that Enter sends with no row chosen. `inline`, the list
 * shows for as long as the box does, and not over the page.
 */
export function ListedBox({
  owner,
  typed,
  onTypedChange,
  open,
  onOpenChange,
  onSearch,
  onChoose,
  onFocus,
  isOwn,
  inline = false,
  beside,
  className,
  ref,
}: SearchBoxProps & {
  onFocus?: () => void
  /** Whether a press there is on the box or its list. */
  isOwn?: (target: Node) => boolean
  inline?: boolean
  /** After the box, in its row. */
  beside?: ReactNode
  className?: string | undefined
}) {
  const { t } = useTranslation()
  const [rows, setRows] = useState<readonly string[]>([])
  const shortcut = searchShortcut()
  const list =
    wordsIn(typed) === "" ? (
      <EmptyBoxRows owner={owner} onChoose={onChoose} onRows={setRows} />
    ) : (
      <InstantResults
        tenantSlug={owner.tenantSlug}
        typed={typed}
        onChoose={onChoose}
        onRows={setRows}
      />
    )
  return (
    <form
      role="search"
      aria-label={t("search.label")}
      onSubmit={(event) => {
        event.preventDefault()
        onSearch()
      }}
      className={className}
    >
      <Autocomplete
        mode="none"
        items={rows}
        // Takes each row's place from `items`. Counted as drawn, rows that come before the
        // box is told of them are lost to it: they light up, but neither scroll nor open.
        virtualized
        inline={inline}
        openOnInputClick
        highlightItemOnHover={false}
        value={typed}
        onValueChange={onTypedChange}
        open={open}
        onOpenChange={(next, details) => {
          // A row chosen closes it by itself, once what was typed is kept. Base UI takes
          // what is beside the rows, such as their headings, for the page.
          if (
            details.reason === "item-press" ||
            (details.reason === "outside-press" &&
              isOwn?.(details.event.target as Node))
          ) {
            details.cancel()
            return
          }
          onOpenChange(next)
        }}
      >
        <div
          className={cn(
            beside && "flex shrink-0 items-center gap-2 border-b p-3",
          )}
        >
          <AutocompleteInput
            ref={ref}
            aria-label={t("search.label")}
            aria-keyshortcuts={shortcut.keys}
            placeholder={t("search.label")}
            enterKeyHint="search"
            // Neither the browser's own list of past entries nor its spelling service
            // is given what is typed (S5).
            autoComplete="off"
            spellCheck={false}
            maxLength={MAX_SEARCH_LENGTH}
            {...(onFocus && { onFocus })}
          >
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupAddon align="inline-end">
              {typed === "" ? (
                <kbd
                  aria-hidden="true"
                  className="me-1 rounded-sm border px-1.5 font-sans whitespace-nowrap pointer-coarse:hidden"
                >
                  {t(shortcut.labelKey)}
                </kbd>
              ) : (
                <AutocompleteClear
                  onClick={() => {
                    // First, as Base UI chooses a row again as the box takes focus, and
                    // then clears that.
                    ref.current?.focus()
                  }}
                >
                  <XIcon aria-hidden="true" />
                  <span className="sr-only">{t("search.clear")}</span>
                </AutocompleteClear>
              )}
            </InputGroupAddon>
          </AutocompleteInput>
          {beside}
        </div>
        {inline
          ? list
          : open && (
              <AutocompleteContent className="w-lg">{list}</AutocompleteContent>
            )}
      </Autocomplete>
    </form>
  )
}
