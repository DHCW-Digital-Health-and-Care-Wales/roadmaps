import { type ReactNode, type Ref, useRef } from "react"

import { Button } from "@/components/ui/button"
import { useMeasure } from "@/lib/use-measure"
import { cn } from "@/lib/utils"

/** One choice of a `SegmentedSwitch`: its value, its words and an optional icon. */
interface SegmentedChoice<T extends string> {
  value: T
  label: string
  /** The button's id, by which a list can be named after the choice. */
  id?: string
  /** Drawn before the words, hidden from screen readers. */
  icon?: ReactNode
  /** The choice's button, where a page can send focus. */
  ref?: Ref<HTMLButtonElement>
}

export interface SegmentedSwitchProps<T extends string> {
  /** The group's accessible name. */
  label: string
  choices: readonly [
    SegmentedChoice<T>,
    SegmentedChoice<T>,
    ...SegmentedChoice<T>[],
  ]
  /** The choice in use: its button is pressed. */
  value: T
  onChoose: (value: T) => void
  /** The buttons' height: 40px, or 32px beside or under a heading. */
  size?: "default" | "sm"
  className?: string | undefined
}

/**
 * What holds a button of the switch, drawn under it and over it: DHCW's grey, with a
 * dark inner ring, while the button is pressed. The holder carries it, not the button,
 * which is transparent over it: on the button it would sort after the focus fill and
 * hide it (`apps/editor/AGENTS.md`), where over it the ring still shows with the fill.
 */
export const holderClasses =
  "relative flex shrink-0 rounded-lg bg-background has-aria-pressed:bg-secondary-hover has-aria-pressed:after:pointer-events-none has-aria-pressed:after:absolute has-aria-pressed:after:inset-0 has-aria-pressed:after:rounded-lg has-aria-pressed:after:inset-ring-2 has-aria-pressed:after:inset-ring-foreground"

/**
 * Each part's squared corners and shared border, side by side or stacked: the first's
 * right or bottom corners, the second's left or top, their borders one.
 */
const JOINED_HOLDER_CLASSES = {
  row: [
    "rounded-r-none has-aria-pressed:after:rounded-r-none",
    "-ml-px rounded-l-none has-aria-pressed:after:rounded-l-none",
  ],
  stacked: [
    "rounded-b-none has-aria-pressed:after:rounded-b-none",
    "-mt-px rounded-t-none has-aria-pressed:after:rounded-t-none",
  ],
} as const

const JOINED_BUTTON_EDGE = {
  row: ["right", "left"],
  stacked: ["bottom", "top"],
} as const

/** Whether the second button has wrapped under the first. */
function hasStacked(group: HTMLElement): boolean {
  const [first, second] = group.children
  return (
    first instanceof HTMLElement &&
    second instanceof HTMLElement &&
    second.offsetTop > first.offsetTop
  )
}

/**
 * A group of joined buttons, the choice in use pressed (`aria-pressed`): the view of
 * a roadmap's items (STY-067) and of the roadmap list (STY-196). Each keeps focus as it
 * is pressed. Where the two don't fit side by side, as at 320px in Welsh, the second
 * wraps under the first and both take the full width, joined top to bottom, so the page
 * never scrolls sideways. For three choices, wrap the labels within a single row.
 */
export function SegmentedSwitch<T extends string>({
  label,
  choices,
  value,
  onChoose,
  size = "default",
  className,
}: SegmentedSwitchProps<T>) {
  const groupRef = useRef<HTMLDivElement>(null)
  // Measured again as the words change, as a count or the language does.
  const stacked = useMeasure(
    groupRef,
    choices.map((choice) => choice.label).join(" "),
    hasStacked,
    false,
  )
  const multiple = choices.length > 2
  const layout = stacked ? "stacked" : "row"
  const holderJoinClasses = JOINED_HOLDER_CLASSES[layout]
  const buttonJoin = JOINED_BUTTON_EDGE[layout]
  return (
    <div
      ref={groupRef}
      role="group"
      aria-label={label}
      className={cn(
        "flex w-fit max-w-full",
        !multiple && "flex-wrap",
        className,
      )}
    >
      {choices.map((choice, index) => {
        const end = index === 0 ? 0 : index === choices.length - 1 ? 1 : null
        return (
          <span
            key={choice.value}
            // Each grows to its line's width, which it fills only once the two stack.
            className={cn(
              holderClasses,
              "grow",
              multiple && "shrink",
              end === null
                ? "-ml-px rounded-none has-aria-pressed:after:rounded-none"
                : holderJoinClasses[end],
            )}
          >
            <Button
              ref={choice.ref}
              id={choice.id}
              variant="toggle"
              size={size}
              wrap={multiple}
              join={end === null ? "both" : buttonJoin[end]}
              aria-pressed={value === choice.value}
              className="w-full"
              onClick={() => {
                onChoose(choice.value)
              }}
            >
              {choice.icon}
              {choice.label}
            </Button>
          </span>
        )
      })}
    </div>
  )
}
