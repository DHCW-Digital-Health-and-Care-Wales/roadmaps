import type { FoundPart } from "../searchable-text"

/** A name with the part a filter found underlined, read as the name alone. */
export function FoundText({
  text,
  part,
}: {
  text: string
  part: FoundPart | null | undefined
}) {
  if (!part) return text
  return (
    <>
      {text.slice(0, part.start)}
      <span className="underline decoration-2 underline-offset-3">
        {text.slice(part.start, part.end)}
      </span>
      {text.slice(part.end)}
    </>
  )
}
