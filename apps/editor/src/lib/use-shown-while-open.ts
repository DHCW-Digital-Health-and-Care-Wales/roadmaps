import { useState } from "react"

/**
 * Tracks `current` while `open` is true, and keeps the last shown value once `open` turns
 * false so a closing dialog's wording does not jump as it fades out.
 */
export function useShownWhileOpen<T>(
  open: boolean,
  current: T,
  equals: (left: T, right: T) => boolean = Object.is,
): T {
  const [shown, setShown] = useState(current)
  if (open && !equals(shown, current)) setShown(current)
  return shown
}
