import type { ReactElement, ReactNode } from "react"

/**
 * A section's heading on a roadmap's page and what goes beside it, as one row that
 * wraps; `end`, when given, at the row's end, and at the end of the next line where it
 * wraps. The heading keeps its place as `end` comes and goes, so focus on it stays.
 */
export function SectionHeadingRow({
  end,
  children,
}: {
  end?: ReactElement | undefined
  children: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {children}
      {end && <div className="ml-auto pl-1">{end}</div>}
    </div>
  )
}
