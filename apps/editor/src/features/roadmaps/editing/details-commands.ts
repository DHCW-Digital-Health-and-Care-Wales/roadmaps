/**
 * Pure editing commands for the open Details outline (`DetailsEditor`, STY-039):
 * translating toolbar actions, typing, keyboard shortcuts and multi-line pastes into
 * state/message/focus outcomes without coupling to React or DOM refs.
 */

import {
  type DetailLine,
  detailText,
  shiftedDetails,
  withoutDetail,
} from "@/domain/roadmap/item-details"

import type { DetailsMessage } from "./details-messages"
import {
  type EditorLine,
  identify,
  joinedToAbove,
  movedDown,
  movedUp,
  nestedUnder,
  parentOf,
  pastedInto,
  type Refusal,
  splitAt,
  typedInto,
  whyNotDown,
  whyNotIn,
  whyNotOut,
  whyNotUp,
} from "./details-outline"

const BLANK: DetailLine = { text: "", level: 0 }

/** The list always holds a detail to write in: an empty one, when it holds no other (D19). */
export function orBlank(lines: readonly EditorLine[]): EditorLine[] {
  return lines.length > 0 ? [...lines] : [identify(BLANK)]
}

/** The text of the detail the one at `index` is nested under, or `null` at the top level. */
export function parentDetailText(
  list: readonly EditorLine[],
  index: number,
): string | null {
  return parentOf(list, index)?.text ?? null
}

/** Where focus goes once a change is drawn: a detail's text, the caret at `caret`. */
export interface DetailFocusTarget {
  readonly id: number
  readonly caret: number
}

export type DetailsActionName =
  "moveOut" | "moveIn" | "moveUp" | "moveDown" | "remove"

/**
 * The effect an outline command asks the editor to apply:
 * - `change`: keep `lines` with `selected`, announce `message`, and schedule `focus` after render;
 * - `refuse`: announce `why` and place `focus` synchronously without changing the list;
 * - `focus`: move focus synchronously to another detail.
 */
export type DetailsCommandResult =
  | {
      readonly kind: "change"
      readonly lines: readonly EditorLine[]
      readonly selected: number
      readonly message: DetailsMessage | null
      readonly focus?: DetailFocusTarget | undefined
    }
  | {
      readonly kind: "refuse"
      readonly why: Refusal
      readonly focus?: DetailFocusTarget | undefined
    }
  | {
      readonly kind: "focus"
      readonly target: DetailFocusTarget
    }

/** Outcome of a keyboard or paste event handled by the outline instead of the browser. */
export interface DetailsInputOutcome {
  readonly preventDefault: true
  readonly effect: DetailsCommandResult | null
}

/** Why each toolbar action is currently refused for the detail at `index`, or `null`. */
export function detailsActionRefusals(
  lines: readonly EditorLine[],
  index: number,
): Record<DetailsActionName, Refusal | null> {
  const selected = lines[index]
  return {
    moveOut: whyNotOut(lines, index),
    moveIn: whyNotIn(lines, index),
    moveUp: whyNotUp(lines, index),
    moveDown: whyNotDown(lines, index),
    remove:
      lines.length === 1 && detailText(selected?.text ?? "") === ""
        ? "nothing"
        : null,
  }
}

function shiftDetail(
  lines: readonly EditorLine[],
  index: number,
  delta: 1 | -1,
  focus?: DetailFocusTarget,
): DetailsCommandResult | null {
  const line = lines[index]
  if (!line) return null
  const why = (delta === 1 ? whyNotIn : whyNotOut)(lines, index)
  if (why) return { kind: "refuse", why, focus }
  const next = shiftedDetails(lines, index, delta)
  return {
    kind: "change",
    lines: next,
    selected: line.id,
    message: {
      kind: delta === 1 ? "movedIn" : "movedOut",
      parent: parentDetailText(next, index),
    },
    focus,
  }
}

function reorderDetail(
  lines: readonly EditorLine[],
  index: number,
  kind: "movedUp" | "movedDown",
  focus?: DetailFocusTarget,
): DetailsCommandResult | null {
  const line = lines[index]
  if (!line) return null
  const why = (kind === "movedUp" ? whyNotUp : whyNotDown)(lines, index)
  if (why) return { kind: "refuse", why, focus }
  const next = (kind === "movedUp" ? movedUp : movedDown)(lines, index)
  return {
    kind: "change",
    lines: next,
    selected: line.id,
    message: { kind },
    focus,
  }
}

function removeDetail(
  lines: readonly EditorLine[],
  index: number,
  focus?: DetailFocusTarget,
): DetailsCommandResult | null {
  const removed = lines[index]
  if (!removed) return null
  const blank = detailText(removed.text) === ""
  if (blank && lines.length === 1) {
    return { kind: "refuse", why: "nothing", focus }
  }
  const next = withoutDetail(lines, index)
  // Focus goes to the detail now in its place, so a second press removes nothing
  // more (D19); with none left, the list's empty detail takes it.
  const after = next[index] ?? next[index - 1] ?? identify(BLANK)
  return {
    kind: "change",
    lines: next.length > 0 ? next : [after],
    selected: after.id,
    message: blank
      ? { kind: "removedEmpty" }
      : {
          kind: "removed",
          detail: detailText(removed.text),
          nested: nestedUnder(lines, index),
          before: lines,
          id: removed.id,
        },
    focus: { id: after.id, caret: 0 },
  }
}

/** Runs one of the five outline toolbar actions on the detail at `index`. */
export function runDetailsAction(
  lines: readonly EditorLine[],
  index: number,
  action: DetailsActionName,
  focus?: DetailFocusTarget,
): DetailsCommandResult | null {
  switch (action) {
    case "moveOut":
      return shiftDetail(lines, index, -1, focus)
    case "moveIn":
      return shiftDetail(lines, index, 1, focus)
    case "moveUp":
      return reorderDetail(lines, index, "movedUp", focus)
    case "moveDown":
      return reorderDetail(lines, index, "movedDown", focus)
    case "remove":
      return removeDetail(lines, index, focus)
  }
}

/** Restores the outline to the state held by a `removed` status message (S25). */
export function undoRemovedDetail(
  message: Extract<DetailsMessage, { kind: "removed" }>,
): DetailsCommandResult {
  const put = message.before.find(({ id }) => id === message.id)
  return {
    kind: "change",
    lines: message.before,
    selected: message.id,
    message: { kind: "putBack", detail: message.detail },
    focus: { id: message.id, caret: put?.text.length ?? 0 },
  }
}

/** Applies typed text to the detail at `index`, stripping leading hyphens/spaces (S9). */
export function applyDetailsTyping(
  lines: readonly EditorLine[],
  index: number,
  value: string,
  selectionStart: number,
): DetailsCommandResult | null {
  const line = lines[index]
  if (!line) return null
  const result = typedInto(lines, index, value)
  const message: DetailsMessage | null = result.refusal
    ? { kind: "refused", why: result.refusal }
    : result.nested > 0
      ? { kind: "movedIn", parent: parentDetailText(result.lines, index) }
      : null
  return {
    kind: "change",
    lines: result.lines,
    selected: line.id,
    message,
    // Text dropped before the caret would otherwise leave it at the end.
    focus:
      result.lead > 0
        ? {
            id: line.id,
            caret: Math.max(0, selectionStart - result.lead),
          }
        : undefined,
  }
}

interface DetailSelection {
  readonly valueLength: number
  readonly selectionStart: number
  readonly selectionEnd: number
}

function handleEnterKey(
  lines: readonly EditorLine[],
  index: number,
  line: EditorLine,
  selection: DetailSelection,
): DetailsInputOutcome {
  // Never a line break in a detail, nor the form confirmed from one (S8).
  if (detailText(line.text) === "") {
    // An empty nested detail steps back out, as a list does in a document (D17).
    return {
      preventDefault: true,
      effect:
        line.level > 0
          ? shiftDetail(lines, index, -1, { id: line.id, caret: 0 })
          : null,
    }
  }
  const next = splitAt(
    lines,
    index,
    selection.selectionStart,
    selection.selectionEnd,
    (text, level) => identify({ text, level }),
  )
  const fresh = next[index + 1]
  if (!fresh) return { preventDefault: true, effect: null }
  return {
    preventDefault: true,
    effect: {
      kind: "change",
      lines: next,
      selected: fresh.id,
      message: { kind: "new", parent: parentDetailText(next, index + 1) },
      focus: { id: fresh.id, caret: 0 },
    },
  }
}

function handleBackspaceKey(
  lines: readonly EditorLine[],
  index: number,
  line: EditorLine,
  atStart: boolean,
): DetailsInputOutcome | null {
  if (!atStart) return null
  if (line.level > 0) {
    return {
      preventDefault: true,
      effect: shiftDetail(lines, index, -1, { id: line.id, caret: 0 }),
    }
  }
  if (index === 0) return null
  // At the top level it joins the detail above (S22).
  const joined = joinedToAbove(lines, index)
  const into = joined.lines[joined.into]
  if (!into) return { preventDefault: true, effect: null }
  return {
    preventDefault: true,
    effect: {
      kind: "change",
      lines: joined.lines,
      selected: into.id,
      message: { kind: line.text === "" ? "removedEmpty" : "joined" },
      focus: { id: into.id, caret: joined.caret },
    },
  }
}

function handleArrowUpKey(
  lines: readonly EditorLine[],
  index: number,
  atStart: boolean,
): DetailsInputOutcome | null {
  if (!atStart || index === 0) return null
  const above = lines[index - 1]
  if (!above) return null
  return {
    preventDefault: true,
    effect: {
      kind: "focus",
      target: { id: above.id, caret: above.text.length },
    },
  }
}

function handleArrowDownKey(
  lines: readonly EditorLine[],
  index: number,
  selection: DetailSelection,
): DetailsInputOutcome | null {
  if (selection.selectionStart !== selection.valueLength) return null
  const below = lines[index + 1]
  if (!below) return null
  return {
    preventDefault: true,
    effect: { kind: "focus", target: { id: below.id, caret: 0 } },
  }
}

/**
 * Handles Enter (S21), Backspace at start (S22) and Up/Down arrows between details (S24);
 * the Tab key is never taken (D6). Returns `null` when the browser handles the key.
 */
export function applyDetailsKey(
  lines: readonly EditorLine[],
  index: number,
  key: string,
  selection: DetailSelection,
): DetailsInputOutcome | null {
  const line = lines[index]
  if (!line) return null
  const atStart = selection.selectionStart === 0 && selection.selectionEnd === 0
  switch (key) {
    case "Enter":
      return handleEnterKey(lines, index, line, selection)
    case "Backspace":
      return handleBackspaceKey(lines, index, line, atStart)
    case "ArrowUp":
      return handleArrowUpKey(lines, index, atStart)
    case "ArrowDown":
      return handleArrowDownKey(lines, index, selection)
    default:
      return null
  }
}

/** Pasted lines become details; text on one line is pasted as the browser does it. */
export function applyDetailsPaste(
  lines: readonly EditorLine[],
  index: number,
  text: string,
): DetailsInputOutcome | null {
  if (!/[\r\n]/.test(text)) return null
  const result = pastedInto(lines, index, text, identify)
  const last = result?.lines[result.last]
  if (!result || !last) return { preventDefault: true, effect: null }
  return {
    preventDefault: true,
    effect: {
      kind: "change",
      lines: result.lines,
      selected: last.id,
      message: {
        kind: "added",
        count: result.added,
        limited: result.limited,
      },
      focus: { id: last.id, caret: last.text.length },
    },
  }
}
