import type { ReactNode } from "react"

/** What a card starts with, its title for one, beside a control in the top-right corner. */
export function CardTopRow({
  corner,
  children,
}: {
  corner: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">{children}</div>
      {/* Out into the padding, so what it is beside keeps its line. */}
      <div className="-my-1.5 -mr-2 shrink-0">{corner}</div>
    </div>
  )
}
