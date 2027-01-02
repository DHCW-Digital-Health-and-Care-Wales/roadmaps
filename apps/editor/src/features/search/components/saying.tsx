import { useEffect, useState } from "react"

import { SETTLING_MS } from "../use-saying"

/** Tells a screen reader `text` a moment after it settles, so that only the last is said. */
export function Saying({ text }: { text: string }) {
  const [said, setSaid] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => {
      setSaid(text)
    }, SETTLING_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [text])
  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {said}
    </div>
  )
}
