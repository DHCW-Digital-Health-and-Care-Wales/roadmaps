import { useState } from "react"

import { activeEntries } from "@/domain/roadmap/active-entries"

import type { EntryAction } from "./list-entry-buttons"

/** Which of a shared list's entries its section shows. */
export type ListView = "active" | "retired"

/** What an Admin may do to an entry in each view: a retired one can't be changed. */
const OFFERED = {
  active: ["change", "retire"],
  retired: ["reinstate"],
} as const satisfies Record<ListView, readonly EntryAction[]>

/**
 * The entries a shared list's section shows, active until its Retired view is chosen. With
 * none retired the view goes back to active for good, not only while there are none, so
 * the next to be retired doesn't bring the Retired view back (STY-247 D10).
 */
export function useListView<
  Entry extends { readonly retiredAt: string | null },
>(entries: readonly Entry[]) {
  const [view, setView] = useState<ListView>("active")
  const active = activeEntries(entries)
  const retired = entries.filter(({ retiredAt }) => retiredAt !== null)
  if (view === "retired" && retired.length === 0) setView("active")
  return {
    setView,
    shown: view === "retired" ? retired : active,
    offered: OFFERED[view],
    /** The `ListSectionHeader`'s, or `null` with none retired to choose. */
    filter:
      retired.length > 0
        ? {
            view,
            onChoose: setView,
            counts: { active: active.length, retired: retired.length },
          }
        : null,
  }
}
