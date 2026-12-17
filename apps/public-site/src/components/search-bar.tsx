import { useStrings } from "../i18n"
import { useEffect, useId, useState, type ReactNode } from "react"
import fieldClasses from "./field.module.css"
import searchClasses from "./search-bar.module.css"

/** How long typing must pause before the result count is announced. */
export const ANNOUNCE_DELAY_MS = 500

/**
 * The search field, any `children` (the organisation filter), then a live
 * count of matching roadmaps from `status`. A change of query is only
 * announced once typing pauses; other changes are announced straight away.
 */
export function SearchBar({
  query,
  onQueryChange,
  status,
  children,
}: {
  query: string
  onQueryChange: (query: string) => void
  /** The result count for a query. */
  status: (query: string) => ReactNode
  children?: ReactNode
}) {
  const strings = useStrings()
  const id = useId()
  // The query the count is for; each keystroke restarts the wait.
  const [announcedQuery, setAnnouncedQuery] = useState(query)
  useEffect(() => {
    const timer = setTimeout(() => {
      setAnnouncedQuery(query)
    }, ANNOUNCE_DELAY_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [query])

  return (
    <div
      role="search"
      aria-label={strings.landing.search}
      className={[fieldClasses.field, searchClasses.search].join(" ")}
    >
      <label htmlFor={id}>{strings.landing.findProduct}</label>
      <p id={`${id}-hint`} className={fieldClasses.hint}>
        {strings.landing.findProductHint}
      </p>
      <input
        id={id}
        aria-describedby={`${id}-hint`}
        type="search"
        autoComplete="off"
        value={query}
        onChange={(event) => {
          onQueryChange(event.target.value)
        }}
      />
      {children}
      <p role="status">{status(announcedQuery)}</p>
    </div>
  )
}
