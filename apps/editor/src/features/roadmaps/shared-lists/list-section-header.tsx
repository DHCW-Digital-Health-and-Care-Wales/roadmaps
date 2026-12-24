import { PlusIcon } from "lucide-react"
import type { ReactNode, RefObject } from "react"

import { Button } from "@/components/ui/button"

export interface ListSectionHeaderProps {
  headingId: string
  /** The heading takes focus once what opened the panel has gone (`useListPanel`). */
  headingRef: RefObject<HTMLHeadingElement | null>
  heading: ReactNode
  /** Why the list can't be changed, where it can't. */
  note: string | null
  /** The button that opens the panel to add an entry; `null` where none may be added. */
  add: {
    id: string
    label: string
    /** While another write to the list is under way. */
    disabled: boolean
    onClick: () => void
  } | null
}

/** A shared list's heading, with Add opposite or a note of who can change the list. */
export function ListSectionHeader({
  headingId,
  headingRef,
  heading,
  note,
  add,
}: ListSectionHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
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
  )
}
