import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"

import type { NavigationChangeSummary } from "@/components/layout/navigation-change-summary"
import { heldApiSessionOf } from "@/domain/auth/auth-client"
import { combineRoadmapChangeCues } from "@/domain/roadmap/roadmap-change-cues"
import { useAuth } from "@/features/auth/use-auth"
import { useTenantPermission } from "@/features/auth/use-tenant-permission"
import { useLanguage } from "@/i18n"

import { usePendingChanges } from "../editing/pending-changes-context"
import { searchKey } from "../searchable-text"
import { groupRoadmaps } from "../group-roadmaps"
import { useRoadmapChangeCues } from "../hooks/use-roadmap-change-cues"
import { useRoadmaps } from "../hooks/use-roadmaps"
import { useRoadmapScope } from "../roadmap-scope"
import { narrowGroups, narrowToRoadmaps } from "./narrow-roadmaps"
import {
  type NavigationFocusTarget,
  type NavigationFilter,
  NavigationFilterContext,
} from "./navigation-filter-context"
import { NAVIGATION_WORDING, navigationAudience } from "./navigation-wording"
import { useClosedFamilies } from "./use-closed-families"

/** How long typing pauses before a screen reader is told how many match (S6). */
export const TYPING_PAUSE_MS = 600

/**
 * Holds the navigation's filter (STY-061), its closed families (STY-062), the reconciled
 * navigation change calculation (STY-219), and whether the count narrows it (STY-063,
 * STY-219), above the shell, so the navigation beside the page, in the drawer, both phone
 * Menu buttons and the shell's spoken total agree from one shared calculation and last
 * between pages (D3, STY-219 D1–D7). Its live region says what the filter finds once
 * typing pauses (STY-061 S6), that every roadmap shows once it is cleared (S5), that
 * every family closed or opened (STY-062 S3), and that only the matching roadmaps show,
 * or every one again (STY-063 S1, S2; STY-219 D2, D5); it is always in the page, as the
 * drawer the filter may be in is not.
 *
 * In API mode it uses `useRoadmapChangeCues` and resets filter, narrowing and spoken
 * state on a change of person or organisation while keeping narrowing across refresh
 * failure and same-organisation role changes while at least two matches remain
 * (`STY-219` S6, D7). Google Sheets mode stays on tab pending edits untouched. Going to a
 * roadmap opens its family (STY-062 S5, D5).
 */
export function NavigationFilterProvider({
  children,
}: {
  children: ReactNode
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const { mode, state: authState } = useAuth()
  const isApiMode = mode === "api"
  const tenantSlug = useRoadmapScope()
  const personId = heldApiSessionOf(authState)?.personId ?? null
  const scope = isApiMode ? `${personId ?? ""}:${tenantSlug ?? ""}` : ""
  const { data: roadmaps } = useRoadmaps()
  const { changes: pendingChanges } = usePendingChanges()
  const apiCues = useRoadmapChangeCues(roadmaps)
  const editsAssigned = useTenantPermission(tenantSlug, "roadmaps:edit")
  const editsAny = useTenantPermission(tenantSlug, "roadmaps:edit-any")

  const [scopeState, setScopeState] = useState(scope)
  const [query, setQuery] = useState("")
  // Counts the keys typed, so each restarts the pause; 0 once cleared, so nothing is said.
  const [typed, setTyped] = useState(0)
  // What was last said, and how many times, so the same words are said again.
  const [said, setSaid] = useState({ text: "", times: 0 })
  // Whether the count was pressed; `onlyChanged` says whether it narrows.
  const [pressed, setPressed] = useState(false)
  const focusOnShowRef = useRef<NavigationFocusTarget | null>(null)

  // Reset filter, narrowing and announcements immediately on a change of person or
  // organisation so no previous organisation's results or spoken total leak (STY-219 S6, D7).
  if (scopeState !== scope) {
    setScopeState(scope)
    setQuery("")
    setTyped(0)
    setSaid({ text: "", times: 0 })
    setPressed(false)
  }
  useEffect(() => {
    focusOnShowRef.current = null
  }, [scope])

  const hasPrivateCue =
    apiCues.byId !== undefined &&
    combineRoadmapChangeCues(apiCues.byId.values()).privateEdits
  const wording =
    NAVIGATION_WORDING[
      navigationAudience({
        isApiMode,
        canEditInTenant: editsAssigned || editsAny,
        hasPrivateCue,
      })
    ]

  const summary: NavigationChangeSummary = {
    count: isApiMode ? apiCues.byId?.size : pendingChanges.size,
    countKey: wording.countKey,
    menuKey: wording.menuKey,
    scope,
  }

  const changedIds: ReadonlySet<string> = isApiMode
    ? new Set(apiCues.byId?.keys() ?? [])
    : new Set(pendingChanges.keys())

  const groups = roadmaps ? groupRoadmaps(roadmaps, language) : null
  // Fewer than two matching roadmaps (or an unread API list, whose count is `undefined`)
  // ends narrowing; in Sheets mode an unread list still holds its tab count >= 2, so the
  // pressed state waits until the list is read again (STY-063 S4, S9; STY-219 D5).
  const matchCount = summary.count
  const enoughMatches = matchCount !== undefined && matchCount >= 2
  if (pressed && !enoughMatches) {
    setPressed(false)
  }
  const canNarrow = groups !== null && enoughMatches

  // The filter narrows only while it shows: kept from before Disconnect in Sheets mode,
  // it waits for the roadmaps to be read again (S11).
  const key = groups ? searchKey(query) : ""
  // The count narrows only while the roadmaps are read, as the filter does. It empties
  // the filter, so the two never narrow together.
  const onlyChanged = pressed && canNarrow
  const found = onlyChanged
    ? narrowToRoadmaps(groups, changedIds)
    : narrowGroups(groups ?? [], key)

  const families = useClosedFamilies(groups)

  const say = (text: string) => {
    setSaid((last) => ({ text, times: last.times + 1 }))
  }
  const sayFound = useEffectEvent(() => {
    // Spaces alone leave the count's narrowing as it was, and say nothing (STY-063 S3).
    if (key === "" && onlyChanged) return
    const count = found.reduce((sum, group) => sum + group.roadmaps.length, 0)
    say(
      key === ""
        ? t("roadmaps.navigation.filter.cleared")
        : t("roadmaps.navigation.filter.found", { count }),
    )
  })
  useEffect(() => {
    if (typed === 0) return
    const timer = setTimeout(sayFound, TYPING_PAUSE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [typed])

  const filter: NavigationFilter = {
    groups,
    found,
    summary,
    changedIds,
    changeCuesOf: apiCues.of,
    canNarrow,
    query,
    key,
    type: (text) => {
      setQuery(text)
      setTyped((count) => count + 1)
      // Typing lets the count go; spaces alone do not (STY-063 S3).
      if (searchKey(text) !== "") setPressed(false)
    },
    clear: () => {
      setQuery("")
      setTyped(0)
      if (!onlyChanged) say(t("roadmaps.navigation.filter.cleared"))
    },
    onlyChanged,
    showChanged: () => {
      if (!canNarrow) return
      setQuery("")
      setTyped(0)
      setPressed(true)
      say(t(wording.showingKey, { count: matchCount }))
    },
    showEveryRoadmap: () => {
      // Spaces typed just before leave no pending saying to repeat it.
      setTyped(0)
      setPressed(false)
      say(t("roadmaps.navigation.showingAll"))
    },
    closed: families.closed,
    allClosed: families.allClosed,
    toggleFamily: families.toggleFamily,
    toggleAllFamilies: () => {
      say(
        t(
          families.allClosed
            ? "roadmaps.navigation.families.allOpened"
            : "roadmaps.navigation.families.allClosed",
        ),
      )
      families.toggleAll()
    },
    requestFocus: (target) => {
      focusOnShowRef.current = target
    },
    takeFocusRequest: (target) => {
      const takes = focusOnShowRef.current === target
      if (takes) focusOnShowRef.current = null
      return takes
    },
  }

  return (
    <NavigationFilterContext value={filter}>
      {children}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {/* Keyed by each saying, so words said again are new to a screen reader. */}
        <span key={said.times}>{said.text}</span>
      </div>
    </NavigationFilterContext>
  )
}
