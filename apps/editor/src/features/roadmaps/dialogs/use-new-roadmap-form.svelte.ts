import {
  checkNewRoadmapInput,
  shortNameInUse,
} from "@/domain/roadmap/new-roadmap"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapChoiceField } from "@/domain/roadmap/roadmap-changes"
import {
  suggestShortName,
  type ShortNameProblem,
} from "@/domain/roadmap/short-name"
import { toAppError, type AppError } from "@/lib/errors"

import { usePendingChangesStore } from "../editing/pending-changes-context.svelte.ts"
import { useAddRoadmap } from "../hooks/use-add-roadmap.svelte.ts"
import { useRoadmapScope } from "../roadmap-scope.svelte.ts"

/** What the form holds; a family or category is its ID, `""` for none. */
export interface NewRoadmapValues {
  title: string
  shortName: string
  familyId: string
  categoryId: string
  productLead: string
}

/** The fields that can be refused, in the form's order. */
const REFUSABLE_FIELDS = [
  "title",
  "shortName",
  "familyId",
  "categoryId",
] as const satisfies readonly (keyof NewRoadmapValues)[]

export type RefusableField = (typeof REFUSABLE_FIELDS)[number]

/** Why each field can't be sent, or was refused by the write. */
export type NewRoadmapFormProblems = {
  title?: "blank"
  /** `taken`: a roadmap, or something else the data source keeps, has it. */
  shortName?: ShortNameProblem | "taken"
} & Partial<Record<RoadmapChoiceField, "not-listed">>

const EMPTY = { title: "", familyId: "", categoryId: "", productLead: "" }

export interface NewRoadmapFormOptions {
  roadmaps: readonly Roadmap[]
  onAdded: (roadmap: Roadmap, tenantSlug: string | null) => void
  onClose: () => void
}

/**
 * The adding form's state (STY-041): what was typed, with the short name following the
 * title until it is changed (S3); what the last attempt found wrong with each field, and
 * a request to focus the first (S4, S6); and a write that failed (S7). A lost answer
 * closes the dialog with `onClose`, as the app is held until a Refresh (DEF-015).
 * Submitting checks the fields, and the short name against `roadmaps`, the list as
 * cached, before anything is sent (D7); the write checks again. Whatever it answers but
 * `added`, everything typed is kept, but a family or category the lists no longer offer,
 * which goes back to none with its field saying so (S6).
 */
export function useNewRoadmapForm(
  options: NewRoadmapFormOptions | (() => NewRoadmapFormOptions),
) {
  const getOptions = typeof options === "function" ? options : () => options
  const add = useAddRoadmap()
  const store = usePendingChangesStore()
  const scope = useRoadmapScope()
  let typed = $state({ ...EMPTY })
  // `null` until it is changed: it follows the title.
  let shortName = $state<string | null>(null)
  let problems = $state<NewRoadmapFormProblems>({})
  let focusRequest = $state<{ field: RefusableField } | null>(null)
  let failure = $state<AppError | null>(null)

  const values = $derived<NewRoadmapValues>({
    ...typed,
    shortName: shortName ?? suggestShortName(typed.title),
  })

  const refuse = (found: NewRoadmapFormProblems) => {
    problems = found
    const first = REFUSABLE_FIELDS.find((field) => found[field])
    focusRequest = first ? { field: first } : null
  }

  const dropChoices = (fields: readonly RoadmapChoiceField[]) => {
    const each = <Value extends string>(value: Value) =>
      Object.fromEntries(fields.map((field) => [field, value])) as Partial<
        Record<RoadmapChoiceField, Value>
      >
    typed = { ...typed, ...each("") }
    problems = { ...problems, ...each("not-listed") }
  }

  const submit = () => {
    if (add.isPending) return
    const { roadmaps, onAdded, onClose } = getOptions()
    const currentValues = values
    const { input, problems: found } = checkNewRoadmapInput({
      ...currentValues,
      familyId: currentValues.familyId || null,
      categoryId: currentValues.categoryId || null,
    })
    const taken =
      !found.shortName &&
      shortNameInUse(input.shortName, { roadmaps, names: [] })
    if (found.title || found.shortName || taken) {
      refuse({ ...found, ...(taken && { shortName: "taken" as const }) })
      return
    }
    refuse({})
    failure = null
    const boundStore = store.current
    const boundTenant = scope.current
    add.mutate(input, {
      onSuccess: (outcome) => {
        switch (outcome.status) {
          case "added":
            // Written, so listed, whatever this tab found gone from the list before.
            boundStore.restoreRoadmaps([outcome.roadmap.id])
            onAdded(outcome.roadmap, boundTenant)
            break
          case "short-name-taken":
            refuse({ shortName: "taken" })
            break
          case "choice-not-listed": {
            dropChoices(outcome.fields)
            const first = REFUSABLE_FIELDS.find((field) =>
              (outcome.fields as readonly string[]).includes(field),
            )
            focusRequest = first ? { field: first } : null
            break
          }
          case "unconfirmed":
            // The app is held, saying the roadmap may have been added (DEF-015).
            onClose()
            break
        }
      },
      onError: (cause) => {
        failure = toAppError(cause)
      },
    })
  }

  return {
    get values(): NewRoadmapValues {
      return values
    },
    change: (field: keyof NewRoadmapValues, value: string) => {
      if (field === "shortName") shortName = value
      else typed = { ...typed, [field]: value }
    },
    /**
     * Puts choices the lists no longer offer back to none, each field saying so: what
     * the write found gone, or what a list read again no longer holds.
     */
    dropChoices,
    get problems(): NewRoadmapFormProblems {
      return problems
    },
    get focusRequest(): { field: RefusableField } | null {
      return focusRequest
    },
    get failure(): AppError | null {
      return failure
    },
    dismissFailure: () => {
      failure = null
    },
    get busy(): boolean {
      return add.isPending
    },
    submit,
  }
}
