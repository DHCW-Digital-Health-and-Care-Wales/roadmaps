// From upstream shadcn's `combobox`, on Base UI's Autocomplete, which offers places to go
// rather than a value to hold, and has no registry item of its own. Deviates from upstream
// (ADR-010): imports cn from @/lib/utils, and the popup and its rows look as
// `dropdown-menu.tsx`'s do. The pointer shades a row with the accent colour, and the row
// the arrow keys are on takes `focus-fill`, as it is where Enter goes: pass
// `highlightItemOnHover={false}` so that the two stay apart. A row is a link
// (`render={<Link … />}`), so a modifier key opens it elsewhere. `AutocompleteList` itself
// scrolls: a list its box controls needs no tab stop of its own. `AutocompleteContent` is
// plain, not Base UI's popup: while that is open it hides the rest of the page from a screen
// reader, the box's own clear button included, though all of it can still take focus. It
// belongs to a box near the top of the page, so it needs no positioning. Upstream's trigger, chips,
// indicator and empty text are left out (knip).
import type * as React from "react"
import { Autocomplete as AutocompletePrimitive } from "@base-ui/react/autocomplete"

import {
  InputGroup,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

const Autocomplete = AutocompletePrimitive.Root

/** The box, in an `InputGroup`, which the popup hangs from; `children` are its addons. */
function AutocompleteInput({
  className,
  children,
  ...props
}: Omit<AutocompletePrimitive.Input.Props, "className"> & {
  className?: string
}) {
  return (
    <AutocompletePrimitive.InputGroup
      render={<InputGroup role="presentation" className={className} />}
    >
      <AutocompletePrimitive.Input render={<InputGroupInput />} {...props} />
      {children}
    </AutocompletePrimitive.InputGroup>
  )
}

/** Empties the box, while it holds anything; `children` name it. */
function AutocompleteClear(props: AutocompletePrimitive.Clear.Props) {
  return (
    <AutocompletePrimitive.Clear
      // Upstream leaves it out of the tab order, where nothing would tell a keyboard of it.
      tabIndex={0}
      render={<InputGroupButton />}
      {...props}
    />
  )
}

/** What holds the list, drawn while it is open, under the nearest positioned box. */
function AutocompleteContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    // eslint-disable-next-line jsx-a11y-x/no-static-element-interactions -- It hears a press only to leave focus in the box.
    <div
      data-slot="autocomplete-content"
      onMouseDown={(event) => {
        event.preventDefault()
      }}
      className={cn(
        "absolute top-full right-0 z-50 mt-1.5 flex max-h-[min(38rem,calc(100dvh-6rem))] min-w-full flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-popup ring-1 ring-border",
        className,
      )}
      {...props}
    />
  )
}

function AutocompleteList({
  className,
  ...props
}: AutocompletePrimitive.List.Props) {
  return (
    <AutocompletePrimitive.List
      data-slot="autocomplete-list"
      className={cn(
        "min-h-0 overflow-y-auto overscroll-contain p-1 outline-none",
        className,
      )}
      {...props}
    />
  )
}

function AutocompleteItem({
  className,
  ...props
}: AutocompletePrimitive.Item.Props) {
  return (
    <AutocompletePrimitive.Item
      data-slot="autocomplete-item"
      // The box keeps focus, and the arrow keys reach every row.
      tabIndex={-1}
      className={cn(
        "flex cursor-default gap-2 rounded-lg px-2 py-1.5 text-body-xs outline-hidden select-none hover:bg-accent hover:text-accent-foreground data-highlighted:focus-fill [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
        className,
      )}
      {...props}
    />
  )
}

function AutocompleteGroup({
  className,
  ...props
}: AutocompletePrimitive.Group.Props) {
  return (
    <AutocompletePrimitive.Group
      data-slot="autocomplete-group"
      className={cn(className)}
      {...props}
    />
  )
}

function AutocompleteLabel({
  className,
  ...props
}: AutocompletePrimitive.GroupLabel.Props) {
  return (
    <AutocompletePrimitive.GroupLabel
      data-slot="autocomplete-label"
      className={cn(
        "px-2 py-1.5 text-body-xs font-bold text-muted-foreground",
        className,
      )}
      {...props}
    />
  )
}

export {
  Autocomplete,
  AutocompleteClear,
  AutocompleteContent,
  AutocompleteGroup,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteLabel,
  AutocompleteList,
}
