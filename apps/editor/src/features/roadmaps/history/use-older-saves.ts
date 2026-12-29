import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"

/** Whether any of `element` shows within its dialog, and within what scrolls inside it. */
function isInView(element: Element): boolean {
  const { top, bottom } = element.getBoundingClientRect()
  const dialog = element.closest("[role=dialog]")
  let around = element.parentElement
  while (around) {
    const bounds = around.getBoundingClientRect()
    if (bottom < bounds.top || top > bounds.bottom) return false
    if (around === dialog) break
    around = around.parentElement
  }
  return true
}

/**
 * Loads older saves without moving the reader (STY-282 S4). The scroll stays where it is,
 * and focus goes from the button, which the new saves push out of view, to the first of
 * them, which takes its place. Where the read fails, it goes to what
 * the failure offers, such as **Retry**, or to the failure itself, and where the list is
 * gone, to the panel's heading. On a phone the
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
  const outOfViewRef = useRef<ReadonlySet<Element | null>>(new Set())
  const [announcement, setAnnouncement] = useState("")
  const waiting = loadingFirst || loading

  // What the reader has scrolled away from, as it stood before the answer moved it. Read
  // as they scroll: an `IntersectionObserver` can report it after the answer is shown.
  useEffect(() => {
    if (!waiting) return
    outOfViewRef.current = new Set()
    const look = () => {
      outOfViewRef.current = new Set(
        [footRef.current, footerRef.current].filter(
          (element) => element !== null && !isInView(element),
        ),
      )
    }
    // Scrolling doesn't bubble, and either the panel or its body can be what scrolls.
    document.addEventListener("scroll", look, true)
    return () => {
      document.removeEventListener("scroll", look, true)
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
      const target =
        date ??
        foot?.querySelector<HTMLElement>("button, a[href]") ??
        foot ??
        headingRef.current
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
      : // A history since refused lists none.
        ids.length > 0
        ? announcement
        : "",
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
