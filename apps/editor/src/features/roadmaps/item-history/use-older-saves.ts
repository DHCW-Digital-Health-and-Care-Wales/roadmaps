import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

/**
 * Loads older saves without moving the reader (STY-282 S4). The scroll stays where it is,
 * and focus goes from the button, which the new saves push out of view, to the first of
 * them, which takes its place. Where the read fails, it goes to **Retry**. On a phone the
 * footer scrolls with the list, so focus there is followed down as the list grows. Focus
 * the reader had already scrolled out of view never pulls them back to it.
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
  const footerRef = useRef<HTMLDivElement>(null)
  const datesRef = useRef(new Map<string, HTMLElement>())
  const listedBeforeRef = useRef<ReadonlySet<string> | null>(null)
  const outOfViewRef = useRef<ReadonlySet<Element>>(new Set())
  const [announcement, setAnnouncement] = useState("")

  // What the reader has scrolled away from, as it stood before the answer moved it.
  useEffect(() => {
    if (!loading || typeof IntersectionObserver === "undefined") return
    const outOfView = new Set<Element>()
    outOfViewRef.current = outOfView
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) outOfView.delete(target)
        else outOfView.add(target)
      }
    })
    for (const { current } of [footRef, footerRef]) {
      if (current) observer.observe(current)
    }
    return () => {
      observer.disconnect()
    }
  }, [loading])

  // Before the paint, and before the dialog takes back the focus a removed button had.
  useLayoutEffect(() => {
    const listedBefore = listedBeforeRef.current
    if (listedBefore === null || loading) return
    listedBeforeRef.current = null
    const added = ids.filter((id) => !listedBefore.has(id))
    const firstAdded = added[0]
    const { activeElement } = document
    const foot = footRef.current
    const footer = footerRef.current
    const follow = (target: Element, from: Element) => {
      if (!outOfViewRef.current.has(from)) {
        target.scrollIntoView({ block: "nearest" })
      }
    }
    if (
      foot &&
      (activeElement === document.body || foot.contains(activeElement))
    ) {
      const date =
        firstAdded === undefined ? undefined : datesRef.current.get(firstAdded)
      const target = date ?? foot.querySelector("button")
      target?.focus({ preventScroll: true })
      // The whole failure, not only its button.
      follow(date ?? foot, foot)
    } else if (activeElement && footer?.contains(activeElement)) {
      follow(activeElement, footer)
    }
    setAnnouncement(
      firstAdded === undefined
        ? ""
        : t("roadmaps.snapshots.history.loadedOlder", { count: added.length }),
    )
  }, [ids, loading, t])

  return {
    announcement: loading
      ? t("roadmaps.snapshots.history.loadingOlder")
      : announcement,
    attachFoot: footRef,
    attachFooter: footerRef,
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
