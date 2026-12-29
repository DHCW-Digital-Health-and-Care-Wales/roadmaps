import { useLayoutEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

/**
 * Loads older saves without moving the reader (STY-282 S4): focus stays on the button and
 * the scroll where it is. Where the button goes, focus goes to what replaces it, **Retry**
 * or **Load older versions**, and after the last page to the first save it added.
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
    if (document.activeElement === document.body) {
      const target =
        footRef.current?.querySelector("button") ??
        (firstAdded === undefined
          ? undefined
          : datesRef.current.get(firstAdded))
      target?.focus({ preventScroll: true })
    }
    if (added.length > 0) {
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
