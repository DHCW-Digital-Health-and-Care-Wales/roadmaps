import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"

/**
 * Loads older saves without moving the reader (STY-282 S4). The scroll stays where it is,
 * and focus goes from the button, which the new saves push out of view, to the first of
 * them, which takes its place. Where the read fails, it goes to **Retry**, or
 * the panel's heading if there is none. On a phone the
 * footer scrolls with the list, so focus there is followed down as the list grows. Focus
 * the reader had already scrolled out of view never pulls them back to it.
 */
export function useOlderSaves({
  ids,
  loadingFirst,
  loading,
  headingRef,
  onLoad,
}: {
  /** The listed versions, in order. */
  ids: readonly string[]
  /** The first page is being read, so there is no list yet. */
  loadingFirst: boolean
  loading: boolean
  headingRef: RefObject<HTMLElement | null>
  onLoad: () => void
}) {
  const { t } = useTranslation()
  const footRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLDivElement>(null)
  const datesRef = useRef(new Map<string, HTMLElement>())
  const listedBeforeRef = useRef<ReadonlySet<string> | null>(null)
  const outOfViewRef = useRef<ReadonlySet<Element>>(new Set())
  const [announcement, setAnnouncement] = useState("")
  const waiting = loadingFirst || loading

  // What the reader has scrolled away from, as it stood before the answer moved it.
  useEffect(() => {
    if (!waiting || typeof IntersectionObserver === "undefined") return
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
  }, [waiting])

  // A list that grows, its first page included, pushes a phone's footer down.
  useLayoutEffect(() => {
    const { activeElement } = document
    const footer = footerRef.current
    if (waiting || !activeElement || !footer?.contains(activeElement)) return
    if (!outOfViewRef.current.has(footer)) {
      activeElement.scrollIntoView({ block: "nearest" })
    }
  }, [waiting])

  // Before the paint, and before the dialog takes back the focus a removed button had.
  useLayoutEffect(() => {
    const listedBefore = listedBeforeRef.current
    if (listedBefore === null || loading) return
    listedBeforeRef.current = null
    const added = ids.filter((id) => !listedBefore.has(id))
    const firstAdded = added[0]
    const { activeElement } = document
    const foot = footRef.current
    if (activeElement === document.body || foot?.contains(activeElement)) {
      const date =
        firstAdded === undefined ? undefined : datesRef.current.get(firstAdded)
      const target = date ?? foot?.querySelector("button") ?? headingRef.current
      target?.focus({ preventScroll: true })
      if (foot && !outOfViewRef.current.has(foot)) {
        // The whole failure, not only its button.
        const shown = date ?? foot
        shown.scrollIntoView({ block: "nearest" })
      }
    }
    setAnnouncement(
      firstAdded === undefined
        ? ""
        : t("roadmaps.snapshots.history.loadedOlder", { count: added.length }),
    )
  }, [ids, loading, headingRef, t])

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
