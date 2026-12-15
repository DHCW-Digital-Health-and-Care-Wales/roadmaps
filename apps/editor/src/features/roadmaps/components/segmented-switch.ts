import type { Snippet } from "svelte"

import type { ElementBox } from "../editing/editable-item-types"

/** One choice of a `SegmentedSwitch`: its value, its words and an optional icon. */
interface SegmentedChoice<T extends string> {
  value: T
  label: string
  /** The button's id, by which a list can be named after the choice. */
  id?: string | undefined
  /** Drawn before the words, hidden from screen readers. */
  icon?: Snippet | undefined
  /** The choice's button, where a page can send focus. */
  ref?: ElementBox<HTMLButtonElement> | undefined
}

export interface SegmentedSwitchProps<T extends string> {
  /** The group's accessible name. */
  label: string
  choices: readonly [SegmentedChoice<T>, SegmentedChoice<T>]
  /** The choice in use: its button is pressed. */
  value: T
  onChoose: (value: T) => void
  /** The buttons' height: 40px, or 32px beside or under a heading. */
  size?: "default" | "sm" | undefined
  class?: string | undefined
}

/**
 * What holds a button of the switch, drawn under it and over it: DHCW's grey, with a
 * dark inner ring, while the button is pressed. The holder carries it, not the button,
 * which is transparent over it: on the button it would sort after the focus fill and
 * hide it (`apps/editor/AGENTS.md`), where over it the ring still shows with the fill.
 */
export const holderClasses =
  "relative flex shrink-0 rounded-lg bg-background has-aria-pressed:bg-secondary-hover has-aria-pressed:after:pointer-events-none has-aria-pressed:after:absolute has-aria-pressed:after:inset-0 has-aria-pressed:after:rounded-lg has-aria-pressed:after:inset-ring-2 has-aria-pressed:after:inset-ring-foreground"
