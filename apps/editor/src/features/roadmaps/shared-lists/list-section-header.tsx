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
  /** The choice of which entries show, for a list with some retired. */
  filter?:
    | (Omit<ListViewFilterProps, "headingRef"> & {
        /** Over the retired entries, while they show. */
        retiredNote: string
      })
    | null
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
  filter = null,
  add,
}: ListSectionHeaderProps) {
  return (
    <>
      <div
        className={cn(
          "flex flex-wrap justify-between gap-3",
          filter ? "items-end" : "items-start",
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
          {filter && (
            <div className="mt-1.5">
              <ListViewFilter
                view={filter.view}
                onChoose={filter.onChoose}
                counts={filter.counts}
                headingRef={headingRef}
              />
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
        <p className="text-muted-foreground">{filter.retiredNote}</p>
      )}
    </>
  )
}
