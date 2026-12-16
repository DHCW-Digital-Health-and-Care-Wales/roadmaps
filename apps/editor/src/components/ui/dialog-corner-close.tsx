// Shared corner close button for `DialogContent` and `AlertDialogContent` (CHO-024,
// CHO-110; ADR-010): a 32px ghost icon button whose icon ends at the popup's `p-6` edge
// (`right-4`) and centres on the `text-heading-m` title (`top-5.5`). Pair with `pe-10` on
// the title so long headings keep clear of the corner.
import type { ComponentType, ReactElement, ReactNode } from "react"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

interface ClosePrimitiveProps {
  "data-slot"?: string
  disabled?: boolean | undefined
  render?: ReactElement
  children?: ReactNode
}

export function DialogCornerClose({
  as: Close,
  label,
  disabled,
  dataSlot,
}: {
  as: ComponentType<ClosePrimitiveProps>
  label: string
  disabled?: boolean | undefined
  dataSlot: string
}) {
  return (
    <Close
      data-slot={dataSlot}
      disabled={disabled}
      // It sits on the popup, not in the header, so it scrolls with the popup on a phone
      // and stays put once pinned.
      render={
        <Button
          variant="ghost"
          size="icon-sm"
          className="absolute top-5.5 right-4"
        />
      }
    >
      <XIcon aria-hidden="true" />
      {/* The label continues no visible name: it is the whole of the button's. */}
      <span className="sr-only">{label}</span>
    </Close>
  )
}
