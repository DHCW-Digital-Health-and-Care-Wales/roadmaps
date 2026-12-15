import { getContext, setContext } from "svelte"
import { SvelteSet } from "svelte/reactivity"

import { useLanguage, useTranslation } from "@/i18n"

import { usePendingChanges } from "../editing/pending-changes-context.svelte.ts"
import { groupRoadmaps, type RoadmapGroup } from "../group-roadmaps"
import { useRoadmaps } from "../hooks/use-roadmaps.svelte.ts"
import { narrowGroups, narrowToRoadmaps, searchKey } from "./narrow-roadmaps"
import { useClosedFamilies } from "./use-closed-families.svelte.ts"

/** How long typing pauses before a screen reader is told how many match (S6). */
export const TYPING_PAUSE_MS = 600

/** What takes focus as the navigation next shows it: opening it from the rail asks for one. */
type NavigationFocusTarget = "search" | "count"

/** The latest announcement for `NavigationSearchAnnouncement`'s polite live region. */
export interface NavigationSearchAnnouncementState {
  readonly text: string
  readonly times: number
}

/**
 * The navigation's search and what it lists (STY-061), the families it keeps closed
 * (STY-062) and whether the count of unpublished changes narrows it (STY-063), held above
 * the routes' pages and shared by the navigation beside the page and in the drawer, so it
 * lasts while the Product Lead moves between pages and as the drawer closes. The search
 * and the narrowing by the count do not last past a reload (D3, STY-063 D4); the closed
 * families do.
 */
export interface NavigationSearch {
  /** Every group of roadmaps, as the list orders them; `null` until they are read. */
  readonly groups: readonly RoadmapGroup[] | null
  /**
   * The groups the navigation narrows to, by the search or the count: `groups` itself
   * while neither narrows it.
   */
  readonly found: readonly RoadmapGroup[]
  /** What the search holds, as typed. */
  readonly query: string
  /**
   * `query` as the search compares it (`searchKey`); blank narrows nothing, as it is
   * while the roadmaps are unread (`groups` is `null`) and the search does not show.
   */
  readonly key: string
  /**
   * Typing in the search: sets `query`, and restarts the pause after which a screen
   * reader is told how many match (S6).
   */
  readonly type: (query: string) => void
  /**
   * Empties the search, telling a screen reader every roadmap shows (S5), unless the
   * count narrows the list, which a blank search leaves as it is (STY-063 S3).
   */
  readonly clear: () => void
  /**
   * The count of unpublished changes shows only the roadmaps with changes (STY-063): while
   * two or more have them and the roadmaps are read. Typing in the search, or fewer than
   * two left with changes, ends it.
   */
  readonly onlyChanged: boolean
  /** Shows only the roadmaps with changes, empties the search and says so (STY-063 S1). */
  readonly showChanged: () => void
  /** Shows every roadmap again, telling a screen reader (STY-063 S2). */
  readonly showEveryRoadmap: () => void
  /**
   * Asks for focus in `target` as it next shows: the rail's spyglass opens the search
   * (STY-061 S9) and its count opens the count (STY-063 S7).
   */
  readonly requestFocus: (target: NavigationFocusTarget) => void
  /** The families closed, by `RoadmapGroup.key`; remembered on this device (STY-062 D4). */
  readonly closed: ReadonlySet<string>
  /** Every family is closed: the button over them opens them rather than closes. */
  readonly allClosed: boolean
  /** Closes the family if it is open, and opens it if it is closed (STY-062 S1). */
  readonly toggleFamily: (key: string) => void
  /**
   * Closes every family, or opens every one once all are closed (STY-062 S3), telling a
   * screen reader which.
   */
  readonly toggleAllFamilies: () => void
  /**
   * Takes the request for focus in `target`, if there is one, clearing it: only that
   * control, once, as it shows.
   */
  readonly takeFocusRequest: (target: NavigationFocusTarget) => boolean
}

const NAVIGATION_SEARCH_KEY = Symbol("NavigationSearchContext")

/**
 * Holds the navigation's search (STY-061), its closed families (STY-062) and whether the
 * count of unpublished changes narrows it (STY-063), above the shell, so the navigation
 * beside the page and in the drawer share them and they last between pages (D3). Pair
 * with `<NavigationSearchAnnouncement said={search.said} />` so screen readers always
 * hear announcements even while the drawer is closed.
 */
export function provideNavigationSearch(): {
  readonly said: NavigationSearchAnnouncementState
} {
  const translation = useTranslation()
  const language = useLanguage()
  const roadmaps = useRoadmaps()
  const pending = usePendingChanges()

  let query = $state("")
  // Counts the keys typed, so each restarts the pause; 0 once cleared, so nothing is said.
  let typed = $state(0)
  // What was last said, and how many times, so the same words are said again.
  let said = $state.raw<NavigationSearchAnnouncementState>({
    text: "",
    times: 0,
  })
  // Whether the count was pressed; `onlyChanged` says whether it narrows.
  let pressed = $state(false)
  let focusOnShow: NavigationFocusTarget | null = null

  const changes = $derived(pending.current.changes)
  // Fewer than two roadmaps with changes leave nothing to narrow to (STY-063 S4).
  $effect.pre(() => {
    if (pressed && changes.size < 2) {
      pressed = false
    }
  })

  const groups = $derived(
    roadmaps.data ? groupRoadmaps(roadmaps.data, language.current) : null,
  )
  // The search narrows only while it shows: kept from before Disconnect, it waits for
  // the roadmaps to be read again (S11).
  const key = $derived(groups ? searchKey(query) : "")
  // The count narrows only while the roadmaps are read, as the search does. It empties
  // the search, so the two never narrow together.
  const onlyChanged = $derived(pressed && changes.size >= 2 && groups !== null)
  const found = $derived.by(() => {
    if (onlyChanged && groups !== null) {
      return narrowToRoadmaps(groups, new SvelteSet(changes.keys()))
    }
    return narrowGroups(groups ?? [], key, language.current)
  })

  const families = useClosedFamilies(() => groups)

  function say(text: string) {
    said = { text, times: said.times + 1 }
  }

  $effect(() => {
    if (typed === 0) return
    const timer = setTimeout(() => {
      // Spaces alone leave the count's narrowing as it was, and say nothing (STY-063 S3).
      if (key === "" && onlyChanged) return
      const count = found.reduce((sum, group) => sum + group.roadmaps.length, 0)
      say(
        key === ""
          ? translation.t("roadmaps.navigation.search.showingAll")
          : translation.t("roadmaps.navigation.search.found", { count }),
      )
    }, TYPING_PAUSE_MS)
    return () => {
      clearTimeout(timer)
    }
  })

  setContext<NavigationSearch>(NAVIGATION_SEARCH_KEY, {
    get groups() {
      return groups
    },
    get found() {
      return found
    },
    get query() {
      return query
    },
    get key() {
      return key
    },
    type: (text: string) => {
      query = text
      typed += 1
      // Typing lets the count go; spaces alone do not (STY-063 S3).
      if (searchKey(text) !== "") pressed = false
    },
    clear: () => {
      query = ""
      typed = 0
      if (!onlyChanged) {
        say(translation.t("roadmaps.navigation.search.showingAll"))
      }
    },
    get onlyChanged() {
      return onlyChanged
    },
    showChanged: () => {
      query = ""
      typed = 0
      pressed = true
      say(
        translation.t("roadmaps.navigation.showingChanged", {
          count: changes.size,
        }),
      )
    },
    showEveryRoadmap: () => {
      // Spaces typed just before leave no pending saying to repeat it.
      typed = 0
      pressed = false
      say(translation.t("roadmaps.navigation.search.showingAll"))
    },
    get closed() {
      return families.closed
    },
    get allClosed() {
      return families.allClosed
    },
    toggleFamily: (familyKey: string) => {
      families.toggleFamily(familyKey)
    },
    toggleAllFamilies: () => {
      say(
        translation.t(
          families.allClosed
            ? "roadmaps.navigation.families.allOpened"
            : "roadmaps.navigation.families.allClosed",
        ),
      )
      families.toggleAll()
    },
    requestFocus: (target: NavigationFocusTarget) => {
      focusOnShow = target
    },
    takeFocusRequest: (target: NavigationFocusTarget) => {
      const takes = focusOnShow === target
      if (takes) focusOnShow = null
      return takes
    },
  })

  return {
    get said() {
      return said
    },
  }
}

/** The navigation's search and what it lists. */
export function useNavigationSearch(): NavigationSearch {
  const search = getContext<NavigationSearch | undefined>(NAVIGATION_SEARCH_KEY)
  if (!search) {
    throw new Error(
      "useNavigationSearch must be used after provideNavigationSearch()",
    )
  }
  return search
}
