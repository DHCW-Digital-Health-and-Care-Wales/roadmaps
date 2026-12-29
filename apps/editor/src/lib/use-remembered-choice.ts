import { useState } from "react"

/** The choices offered; the first is what someone who has never chosen gets. */
type Choices<Choice extends string> = readonly [Choice, ...Choice[]]

/**
 * One of a few ways to show something, kept on this device under `key` for the next page
 * and the next visit: a convenience, never sensitive. It is read as the page opens. What
 * is kept but isn't one of `choices`, or can't be read, gives the first of them, and
 * failing to keep one is never an error: it still applies for the visit.
 */
export function useRememberedChoice<Choice extends string>(
  key: string,
  choices: Choices<Choice>,
): [Choice, (choice: Choice) => void] {
  const [chosen, setChosen] = useState(() => readChoice(key, choices))
  return [
    chosen,
    (choice) => {
      setChosen(choice)
      storeChoice(key, choices, choice)
    },
  ]
}

function readChoice<Choice extends string>(
  key: string,
  choices: Choices<Choice>,
): Choice {
  try {
    const stored = localStorage.getItem(key)
    return choices.find((choice) => choice === stored) ?? choices[0]
  } catch {
    return choices[0]
  }
}

function storeChoice<Choice extends string>(
  key: string,
  choices: Choices<Choice>,
  choice: Choice,
): void {
  try {
    if (choice === choices[0]) localStorage.removeItem(key)
    else localStorage.setItem(key, choice)
  } catch {
    // The choice still applies for this visit.
  }
}
