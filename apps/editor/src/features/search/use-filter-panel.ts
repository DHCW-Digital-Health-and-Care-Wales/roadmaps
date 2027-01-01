import { useState } from "react"

import type { FilterKey, Filters } from "./filters"

/** The filters open to begin with; any other opens where something in it is chosen. */
const OPEN_AT_FIRST: readonly FilterKey[] = ["in", "tag", "for"]

/** What the reader has opened and ticked, kept as the panel moves into a phone's screen. */
export function useFilterPanel() {
  const [opened, setOpened] = useState<Partial<Record<FilterKey, boolean>>>({})
  const [listedInFull, setListedInFull] = useState<readonly FilterKey[]>([])
  const [ticked, setTicked] = useState<Filters>({})
  return {
    isOpen: (key: FilterKey, filters: Filters) =>
      opened[key] ??
      (OPEN_AT_FIRST.includes(key) || (filters[key] ?? []).length > 0),
    setOpen: (key: FilterKey, open: boolean) => {
      setOpened((before) => ({ ...before, [key]: open }))
    },
    isListedInFull: (key: FilterKey) => listedInFull.includes(key),
    toggleListedInFull: (key: FilterKey) => {
      setListedInFull((before) =>
        before.includes(key)
          ? before.filter((each) => each !== key)
          : [...before, key],
      )
    },
    /** The choices ticked or unticked since the page opened, which stay listed. */
    ticked,
    /** Keeps a choice where it is, and its filter open, whatever it is unticked to. */
    noteTicked: (key: FilterKey, id: string) => {
      setOpened((before) => ({ ...before, [key]: true }))
      setTicked((before) => ({
        ...before,
        [key]: [...new Set([...(before[key] ?? []), id])],
      }))
    },
  }
}

export type FilterPanelState = ReturnType<typeof useFilterPanel>
