import { Fragment } from "react"

import type { FoundPart } from "../searchable-text"

export interface FoundTextProps {
  text: string
  /** Each part found, in order and apart. */
  parts: readonly FoundPart[] | null | undefined
  /**
   * How a part found is marked: underlined, or, among a search's results, whose titles are
   * underlined as links are, also shaded and bold.
   */
  mark?: "underline" | "highlight"
}

const MARK_CLASSES = {
  underline: "underline decoration-2 underline-offset-3",
  // `focus-link` clears its fill, so that a focused link's own shows (ADR-010).
  highlight:
    "bg-status-info-bg font-bold text-status-info-fg underline decoration-2 underline-offset-3",
}

/** A text with the parts a filter or a search found marked, read as the text alone. */
export function FoundText({ text, parts, mark = "underline" }: FoundTextProps) {
  if (!parts || parts.length === 0) return text
  return (
    <>
      {parts.map(({ start, end }, index) => (
        <Fragment key={start}>
          {text.slice(parts[index - 1]?.end ?? 0, start)}
          <span data-slot="found" className={MARK_CLASSES[mark]}>
            {text.slice(start, end)}
          </span>
        </Fragment>
      ))}
      {text.slice(parts.at(-1)?.end)}
    </>
  )
}
