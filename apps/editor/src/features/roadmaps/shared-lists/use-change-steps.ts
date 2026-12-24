import { useEffect, useRef, useState } from "react"

import type { AppError } from "@/lib/errors"

import { affectsNothing, type ChangeImpact } from "./change-impact"

/** The step a change is at, with what it asks. */
type ChangeStep<Asked, Conflict> =
  | { at: "form" }
  /** To confirm, naming the roadmaps it affects. */
  | { at: "confirm"; asked: Asked }
  /** To decide, each field someone else changed. */
  | { at: "review"; conflicts: readonly Conflict[] }

/**
 * The steps of the side panel that changes a shared list's entry (STY-248 D5): the form;
 * for an entry roadmaps use, a confirmation naming them; and, after a refusal, each
 * conflict to decide, then the form again. Focus goes to a new step's title, and back to
 * Save changes from the confirmation.
 */
export function useChangeSteps<
  Asked extends { impact: ChangeImpact },
  Conflict,
>() {
  const [step, setStep] = useState<ChangeStep<Asked, Conflict>>({ at: "form" })
  const [error, setError] = useState<AppError | null>(null)
  // Where focus goes as a step is shown: each new request moves it once.
  const [stepFocus, setStepFocus] = useState<{ on: "title" | "save" } | null>(
    null,
  )
  const titleRef = useRef<HTMLHeadingElement>(null)
  const saveRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (stepFocus === null) return
    const ref = stepFocus.on === "title" ? titleRef : saveRef
    ref.current?.focus()
  }, [stepFocus])

  const confirm = (asked: Asked) => {
    setStep({ at: "confirm", asked })
    setStepFocus({ on: "title" })
  }

  return {
    step,
    /** Why the last attempt failed, over the form. */
    error,
    setError,
    titleRef,
    saveRef,
    confirm,
    /** Writes a checked change now if nothing uses the entry; otherwise asks first. */
    proceed: (asked: Asked, write: (asked: Asked) => void) => {
      if (affectsNothing(asked.impact)) write(asked)
      else confirm(asked)
    },
    backToEdit: () => {
      setStep({ at: "form" })
      setStepFocus({ on: "save" })
    },
    /** Shows the form again, whose own problems take focus. */
    backToFix: () => {
      setStep({ at: "form" })
    },
    fail: (cause: AppError) => {
      setError(cause)
      if (step.at === "form") return
      setStep({ at: "form" })
      setStepFocus({ on: "title" })
    },
    review: (conflicts: readonly Conflict[]) => {
      setStep({ at: "review", conflicts })
      setStepFocus({ on: "title" })
    },
    /** One conflict decided: the rest, or the form, take its place. */
    decided: (conflict: Conflict) => {
      setStep((current) => {
        if (current.at !== "review") return current
        const conflicts = current.conflicts.filter((each) => each !== conflict)
        return conflicts.length > 0
          ? { at: "review", conflicts }
          : { at: "form" }
      })
      // The button pressed goes with its conflict.
      setStepFocus({ on: "title" })
    },
  }
}
