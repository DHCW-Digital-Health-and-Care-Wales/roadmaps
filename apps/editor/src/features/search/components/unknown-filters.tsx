import { InsetText } from "@/components/layout/inset-text"

/** What `useUnknownFilters` says, above the results. */
export function UnknownFilters({ lines }: { lines: readonly string[] }) {
  return (
    lines.length > 0 && (
      <InsetText tone="info" className="flex flex-col gap-2 wrap-anywhere">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </InsetText>
    )
  )
}
