import { ChevronDownIcon } from "lucide-react"
import type { ReactNode } from "react"

import { CollapsibleTrigger } from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"

export interface DisclosureTriggerProps {
  /** Whether the `Collapsible` it is in is open. */
  open: boolean
  id?: string | undefined
  children: ReactNode
}

/** A quiet disclosure's button: a line of link text with a chevron, inside a `Collapsible`. */
export function DisclosureTrigger({
  open,
  id,
  children,
}: DisclosureTriggerProps) {
  return (
    <CollapsibleTrigger
      id={id}
      render={
        <button
          type="button"
          // A line of text 32px tall, pressed across 44px.
          className="relative flex min-h-8 items-center gap-1 text-left text-link outline-none after:absolute after:inset-x-0 after:-inset-y-1.5 hover:text-link-hover focus-visible:focus-link"
        />
      }
    >
      <span className="underline underline-offset-4">{children}</span>
      <ChevronDownIcon
        aria-hidden="true"
        className={cn(
          "size-4 shrink-0 transition-transform",
          open && "rotate-180",
        )}
      />
    </CollapsibleTrigger>
  )
}
