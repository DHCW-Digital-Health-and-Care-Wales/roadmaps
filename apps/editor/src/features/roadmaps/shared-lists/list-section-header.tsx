import { PlusIcon } from "lucide-react"
import type { ReactNode, RefObject } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { ListViewFilter, type ListViewFilterProps } from "./list-view-filter"

export interface ListSectionHeaderProps {
  headingId: string
  /** The heading takes focus once what opened the panel has gone (`useListPanel`). */
  headingRef: RefObject<HTMLHeadingElement | null>
  heading: ReactNode
  /** Why the list can't be changed, where it can't. */
  note: string | null
  /** Which of the list's entries show, for a list that can have some retired. */
  filter?: Omit<ListViewFilterProps, "headingRef">
  /** Over the retired entries, while they show. */
  retiredNote?: string
  /** The button that opens the panel to add an entry; `null` where none may be added. */
  add: {
    id: string
    label: string
    /** While another write to the list is under way. */
    disabled: boolean
    onClick: () => void
  } | null
}

/**
 * A shared list's heading, with a note of who can change the list, or the choice of which
 * entries show, under it, and Add opposite.
 */
export function ListSectionHeader({
  headingId,
  headingRef,
  heading,
  note,
  filter,
  retiredNote,
  add,
}: ListSectionHeaderProps) {
  const filtered = filter !== undefined && filter.counts.retired > 0
  return (
    <>
      <div
        className={cn(
          "flex flex-wrap justify-between gap-3",
          filtered ? "items-end" : "items-start",
        )}
      >
        <div className="flex flex-col gap-1.5">
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="text-heading-l outline-none focus-visible:focus-ring"
          >
            {heading}
          </h2>
          {note !== null && <p className="text-muted-foreground">{note}</p>}
          {filtered && (
            <div className="mt-1.5">
              <ListViewFilter {...filter} headingRef={headingRef} />
            </div>
          )}
        </div>
        {add && (
          <Button
            id={add.id}
            variant="secondary"
            disabled={add.disabled}
            onClick={add.onClick}
          >
            <PlusIcon data-icon="inline-start" aria-hidden="true" />
            {add.label}
          </Button>
        )}
      </div>
      {filter?.view === "retired" && (
        <p className="text-muted-foreground">{retiredNote}</p>
      )}
    </>
  )
}
