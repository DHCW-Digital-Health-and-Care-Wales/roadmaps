import { useLayoutEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

/**
 * Loads older saves without moving the reader (STY-282 S4). The scroll stays where it is,
 * and focus goes from the button, which the new saves push out of view, to the first of
 * them, which takes its place. Where the read fails, it goes to **Retry**.
 */
export function useOlderSaves({
  ids,
  loading,
  onLoad,
}: {
  /** The listed versions, in order. */
  ids: readonly string[]
  loading: boolean
  onLoad: () => void
}) {
  const { t } = useTranslation()
  const footRef = useRef<HTMLDivElement>(null)
  const datesRef = useRef(new Map<string, HTMLElement>())
  const listedBeforeRef = useRef<ReadonlySet<string> | null>(null)
  const [announcement, setAnnouncement] = useState("")

  // Before the paint, and before the dialog takes back the focus a removed button had.
  useLayoutEffect(() => {
    const listedBefore = listedBeforeRef.current
    if (listedBefore === null || loading) return
    listedBeforeRef.current = null
    const added = ids.filter((id) => !listedBefore.has(id))
    const firstAdded = added[0]
    const { activeElement } = document
    // A reader who has moved on while it loaded stays where they are.
    if (
      activeElement === document.body ||
      footRef.current?.contains(activeElement)
    ) {
      const target =
        firstAdded === undefined
          ? footRef.current?.querySelector("button")
          : datesRef.current.get(firstAdded)
      target?.focus({ preventScroll: true })
    }
    if (firstAdded !== undefined) {
      setAnnouncement(
        t("roadmaps.snapshots.history.loadedOlder", { count: added.length }),
      )
    }
  }, [ids, loading, t])

  return {
    announcement: loading
      ? t("roadmaps.snapshots.history.loadingOlder")
      : announcement,
    attachFoot: footRef,
    attachDate: (id: string, node: HTMLElement | null) => {
      if (node) datesRef.current.set(id, node)
      else datesRef.current.delete(id)
    },
    loadOlder: () => {
      listedBeforeRef.current = new Set(ids)
      onLoad()
    },
  }
}
