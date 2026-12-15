import type { Roadmap } from "@/domain/roadmap/roadmap"

import type {
  EditRoadmapFormProps,
  FormDialogProps,
} from "../dialogs/dialog-types"
import { editRoadmap, type RoadmapValues } from "./pending-changes"
import { usePendingChangesStore } from "./pending-changes-context.svelte.ts"

/** The page's one roadmap dialog, editing, as `useRoadmapEdit` gives it. */
export interface RoadmapEdit {
  /** What `RoadmapDialog` takes. */
  readonly dialog: Pick<EditRoadmapFormProps, "roadmap" | "onDone"> &
    Pick<FormDialogProps, "open" | "onClose" | "opener">
  /** Opens the dialog; `from` is the control pressed, where focus returns as it closes. */
  readonly open: (from: HTMLElement | null) => void
}

/**
 * The roadmap dialog of a roadmap's page, opened on its product details (STY-043),
 * which the page holds, since two controls open it: Edit in the open details, and
 * "Edit product details" in More (STY-065 S5). Done keeps the edits pending, made from
 * the roadmap as read and as shown when the dialog opened: a co-lead's change read
 * while it is open never changes what Done keeps.
 */
export function useRoadmapEdit(
  roadmap: Roadmap | (() => Roadmap),
  shown: Roadmap | (() => Roadmap),
): RoadmapEdit {
  const getRoadmap = typeof roadmap === "function" ? roadmap : () => roadmap
  const getShown = typeof shown === "function" ? shown : () => shown
  const store = usePendingChangesStore()
  let opened = $state.raw<{ read: Roadmap; shown: Roadmap } | null>(null)
  let openerEl: HTMLElement | null = null

  const close = () => {
    opened = null
  }

  const onDone = (values: RoadmapValues) => {
    if (!opened) return
    const currentRoadmap = getRoadmap()
    const currentOpened = opened
    store.current.update(currentRoadmap.id, (current) =>
      editRoadmap(current, currentOpened.read, values, {
        shown: currentOpened.shown,
        latest: currentRoadmap,
      }),
    )
    close()
  }

  return {
    dialog: {
      get open() {
        return opened !== null
      },
      // As shown when it opened, so its options match the values it holds, whatever a
      // Refresh reads meanwhile (DEF-005).
      get roadmap() {
        return opened?.shown ?? getShown()
      },
      onDone,
      onClose: close,
      opener: () => openerEl,
    },
    open: (from) => {
      openerEl = from
      opened = { read: getRoadmap(), shown: getShown() }
    },
  }
}
