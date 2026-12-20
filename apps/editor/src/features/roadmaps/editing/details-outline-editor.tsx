import {
  ArrowDownIcon,
  ArrowUpIcon,
  ListIndentDecreaseIcon,
  ListIndentIncreaseIcon,
  Trash2Icon,
} from "lucide-react"
import {
  type ClipboardEvent,
  type ComponentType,
  type KeyboardEvent,
  type MouseEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import {
  detailText,
  shiftedDetails,
  withoutDetail,
} from "@/domain/roadmap/item-details"
import { cn } from "@/lib/utils"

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
import {
  detailName,
  type DetailsMessage,
  detailsMessageText,
} from "./details-messages"
import { OpeningFieldStatus } from "./opening-field"

/** Where focus goes once a change is drawn: a detail's text, the caret at `caret`. */
interface FocusTarget {
  readonly id: number
  readonly caret: number
}

type ActionName = "moveOut" | "moveIn" | "moveUp" | "moveDown" | "remove"

/** The buttons under the list, in order; the last three show as icons. */
const ACTIONS: readonly {
  name: ActionName
  Icon: ComponentType<{ "aria-hidden": "true" }>
  iconOnly: boolean
}[] = [
  { name: "moveOut", Icon: ListIndentDecreaseIcon, iconOnly: false },
  { name: "moveIn", Icon: ListIndentIncreaseIcon, iconOnly: false },
  { name: "moveUp", Icon: ArrowUpIcon, iconOnly: true },
  { name: "moveDown", Icon: ArrowDownIcon, iconOnly: true },
  { name: "remove", Icon: Trash2Icon, iconOnly: true },
]

/** The indent of each level a detail can show at. */
const indentClasses = ["pl-0", "pl-5", "pl-10"] as const

interface DetailsEditorProps {
  lines: readonly EditorLine[]
  /** The detail the buttons act on, and the list's one stop for the Tab key (S24). */
  current: number
  /** Called once the outline is first drawn. */
  onOpened: () => void
  onSelect: (id: number) => void
  /** Keeps a changed list, with the detail then selected. */
  onApply: (lines: readonly EditorLine[], current: number) => void
}

/**
 * The open Details field's outline. Enter starts the next detail (S21), Backspace at
 * the start of one moves it out or joins it to the one above (S22), and the Up and Down
 * arrows at a detail's start and end move between details (S24); the Tab key is never
 * taken (D6). Each move, addition, removal and refusal is said in a status line, and
 * focus stays in the field (S13).
 */
export function DetailsEditor({
  lines,
  current,
  onOpened,
  onSelect,
  onApply,
}: DetailsEditorProps) {
  const { t } = useTranslation()
  // Numbered, so a message said twice running is still a new one.
  const [said, setSaid] = useState<{
    serial: number
    message: DetailsMessage
  } | null>(null)
  const say = (message: DetailsMessage | null) => {
    setSaid((last) => message && { serial: (last?.serial ?? 0) + 1, message })
  }
  const fieldsRef = useRef(new Map<number, HTMLTextAreaElement>())
  // Where the caret was in the current detail when focus last left its text (S23).
  const caretRef = useRef(0)

  // Focus is moved once the change that asked for it has been drawn.
  const focusNextRef = useRef<FocusTarget | null>(null)
  const place = ({ id, caret: at }: FocusTarget) => {
    const field = fieldsRef.current.get(id)
    field?.focus()
    field?.setSelectionRange(at, at)
  }
  useLayoutEffect(() => {
    if (focusNextRef.current) place(focusNextRef.current)
    focusNextRef.current = null
  })
  // As the field opens, focus is at the end of the detail last written in.
  const opened = useEffectEvent(() => {
    const field = fieldsRef.current.get(current)
    if (field) place({ id: current, caret: field.value.length })
    onOpened()
  })
  useEffect(() => {
    opened()
  }, [])

  const indexOf = (id: number) => lines.findIndex((line) => line.id === id)
  const parentText = (list: readonly EditorLine[], index: number) =>
    parentOf(list, index)?.text ?? null

  /** Keeps a changed list, says it, and puts focus where the change leaves it. */
  const change = (
    next: readonly EditorLine[],
    selected: number,
    message: DetailsMessage | null,
    focus?: FocusTarget,
  ) => {
    onApply(next, selected)
    say(message)
    if (focus) focusNextRef.current = focus
  }
  const refuse = (why: Refusal, focus?: FocusTarget) => {
    say({ kind: "refused", why })
    if (focus) place(focus)
  }

  const shift = (
    index: number,
    id: number,
    direction: 1 | -1,
    focus?: FocusTarget,
  ) => {
    const why =
      direction === 1 ? whyNotIn(lines, index) : whyNotOut(lines, index)
    if (why) {
      refuse(why, focus)
      return
    }
    const next = shiftedDetails(lines, index, direction)
    change(
      next,
      id,
      {
        kind: direction === 1 ? "movedIn" : "movedOut",
        parent: parentText(next, index),
      },
      focus,
    )
  }
  const move = (
    index: number,
    id: number,
    kind: "movedUp" | "movedDown",
    focus?: FocusTarget,
  ) => {
    const why = (kind === "movedUp" ? whyNotUp : whyNotDown)(lines, index)
    if (why) {
      refuse(why, focus)
      return
    }
    const next = (kind === "movedUp" ? movedUp : movedDown)(lines, index)
    change(next, id, { kind }, focus)
  }
  const remove = (index: number, focus?: FocusTarget) => {
    const removed = lines[index]
    if (!removed) return
    const blank = detailText(removed.text) === ""
    if (blank && lines.length === 1) {
      refuse("nothing", focus)
      return
    }
    const next = withoutDetail(lines, index)
    // Focus goes to the detail now in its place, so a second press removes nothing
    // more (D19); with none left, the list's empty detail takes it.
    const after =
      next[index] ?? next[index - 1] ?? identify({ text: "", level: 0 })
    change(
      next.length > 0 ? next : [after],
      after.id,
      blank
        ? { kind: "removedEmpty" }
        : {
            kind: "removed",
            detail: detailText(removed.text),
            nested: nestedUnder(lines, index),
            before: lines,
            id: removed.id,
          },
      { id: after.id, caret: 0 },
    )
  }
  const undoRemove = (message: DetailsMessage & { kind: "removed" }) => {
    const put = message.before.find(({ id }) => id === message.id)
    change(
      message.before,
      message.id,
      { kind: "putBack", detail: message.detail },
      { id: message.id, caret: put?.text.length ?? 0 },
    )
  }

  const typed = (line: EditorLine, field: HTMLTextAreaElement) => {
    const index = indexOf(line.id)
    const result = typedInto(lines, index, field.value)
    const message: DetailsMessage | null = result.refusal
      ? { kind: "refused", why: result.refusal }
      : result.nested > 0
        ? { kind: "movedIn", parent: parentText(result.lines, index) }
        : null
    change(
      result.lines,
      line.id,
      message,
      // Text dropped before the caret would otherwise leave it at the end.
      result.lead > 0
        ? {
            id: line.id,
            caret: Math.max(0, field.selectionStart - result.lead),
          }
        : undefined,
    )
  }

  const enter = (
    line: EditorLine,
    index: number,
    field: HTMLTextAreaElement,
  ) => {
    if (detailText(line.text) === "") {
      // An empty nested detail steps back out, as a list does in a document (D17).
      if (line.level > 0) shift(index, line.id, -1, { id: line.id, caret: 0 })
      return
    }
    const next = splitAt(
      lines,
      index,
      field.selectionStart,
      field.selectionEnd,
      (text, level) => identify({ text, level }),
    )
    const fresh = next[index + 1]
    if (!fresh) return
    change(
      next,
      fresh.id,
      { kind: "new", parent: parentText(next, index + 1) },
      { id: fresh.id, caret: 0 },
    )
  }

  const backspace = (line: EditorLine, index: number) => {
    if (line.level > 0) {
      shift(index, line.id, -1, { id: line.id, caret: 0 })
      return
    }
    // At the top level it joins the detail above (S22).
    const joined = joinedToAbove(lines, index)
    const into = joined.lines[joined.into]
    if (!into) return
    change(
      joined.lines,
      into.id,
      { kind: line.text === "" ? "removedEmpty" : "joined" },
      { id: into.id, caret: joined.caret },
    )
  }

  const keyed = (
    event: KeyboardEvent<HTMLTextAreaElement>,
    line: EditorLine,
  ) => {
    if (event.nativeEvent.isComposing) return
    const field = event.currentTarget
    const index = indexOf(line.id)
    const atStart = field.selectionStart === 0 && field.selectionEnd === 0
    switch (event.key) {
      case "Enter":
        // Never a line break in a detail, nor the form confirmed from one (S8).
        event.preventDefault()
        enter(line, index, field)
        break
      case "Backspace":
        if (!atStart || (index === 0 && line.level === 0)) return
        event.preventDefault()
        backspace(line, index)
        break
      case "ArrowUp": {
        const above = lines[index - 1]
        if (!atStart || !above) return
        event.preventDefault()
        place({ id: above.id, caret: above.text.length })
        break
      }
      case "ArrowDown": {
        const below = lines[index + 1]
        if (field.selectionStart !== field.value.length || !below) return
        event.preventDefault()
        place({ id: below.id, caret: 0 })
        break
      }
    }
  }

  /** Pasted lines become details; text on one line is pasted as the browser does it. */
  const pasted = (
    event: ClipboardEvent<HTMLTextAreaElement>,
    line: EditorLine,
  ) => {
    const text = event.clipboardData.getData("text")
    if (!/[\r\n]/.test(text)) return
    event.preventDefault()
    const result = pastedInto(lines, indexOf(line.id), text, identify)
    const last = result?.lines[result.last]
    if (!result || !last) return
    change(
      result.lines,
      last.id,
      { kind: "added", count: result.added, limited: result.limited },
      { id: last.id, caret: last.text.length },
    )
  }

  const currentIndex = Math.max(0, indexOf(current))
  const selected = lines[currentIndex]
  const why: Record<ActionName, Refusal | null> = {
    moveOut: whyNotOut(lines, currentIndex),
    moveIn: whyNotIn(lines, currentIndex),
    moveUp: whyNotUp(lines, currentIndex),
    moveDown: whyNotDown(lines, currentIndex),
    remove:
      lines.length === 1 && detailText(selected?.text ?? "") === ""
        ? "nothing"
        : null,
  }
  const act = (name: ActionName, event: MouseEvent<HTMLButtonElement>) => {
    if (!selected) return
    // Chosen with a pointer, the caret goes back to the detail's text where it was;
    // chosen with the keyboard, focus stays on the button (S23).
    const focus =
      event.detail > 0
        ? { id: selected.id, caret: caretRef.current }
        : undefined
    switch (name) {
      case "moveOut":
        shift(currentIndex, selected.id, -1, focus)
        break
      case "moveIn":
        shift(currentIndex, selected.id, 1, focus)
        break
      case "moveUp":
        move(currentIndex, selected.id, "movedUp", focus)
        break
      case "moveDown":
        move(currentIndex, selected.id, "movedDown", focus)
        break
      case "remove":
        remove(currentIndex, focus)
    }
  }

  const subject = detailName(selected?.text ?? "", t)
  const actionButton = ({ name, Icon, iconOnly }: (typeof ACTIONS)[number]) => {
    const word = t(`roadmaps.edit.details.actions.${name}`)
    return (
      <Button
        key={name}
        type="button"
        variant="secondary"
        size={iconOnly ? "icon-sm" : "sm"}
        title={iconOnly ? word : undefined}
        // It can still be reached and chosen, and then says why (S23).
        aria-disabled={why[name] !== null}
        onClick={(event) => {
          act(name, event)
        }}
      >
        {/* Faded inside, so the button's own focus indicator stays whole. */}
        <span className="inline-flex items-center gap-1.5 group-aria-disabled/button:opacity-50">
          <Icon aria-hidden="true" />
          <span className={cn(iconOnly && "sr-only")}>{word}</span>
        </span>{" "}
        <span className="sr-only">{subject}</span>
      </Button>
    )
  }

  const message = said?.message
  const text = message ? detailsMessageText(message, t) : ""
  const loud =
    message?.kind === "refused" ||
    message?.kind === "removed" ||
    (message?.kind === "added" && message.limited)

  return (
    <>
      <ul className="flex flex-col border-2 border-input bg-background p-1">
        {lines.map((line, index) => {
          const parent = parentText(lines, index)
          return (
            <li
              key={line.id}
              className={cn(
                "flex items-start gap-1.5",
                indentClasses[line.level],
                line.id === selected?.id && "bg-muted",
              )}
            >
              <span
                aria-hidden="true"
                className="mt-3.5 size-1.5 shrink-0 rounded-full bg-foreground"
              />
              <textarea
                ref={(field) => {
                  if (field) fieldsRef.current.set(line.id, field)
                  else fieldsRef.current.delete(line.id)
                }}
                rows={1}
                value={line.text}
                tabIndex={line.id === selected?.id ? 0 : -1}
                aria-label={
                  parent === null
                    ? t("roadmaps.edit.details.name.top", {
                        position: index + 1,
                        total: lines.length,
                      })
                    : t("roadmaps.edit.details.name.nested", {
                        position: index + 1,
                        total: lines.length,
                        parent: detailName(parent, t),
                      })
                }
                autoCapitalize="sentences"
                className="field-sizing-content min-h-8 min-w-0 flex-1 resize-none rounded-none bg-transparent px-1.5 py-1 text-body wrap-anywhere text-foreground outline-none focus-visible:focus-ring"
                onFocus={() => {
                  if (line.id !== current) onSelect(line.id)
                }}
                onBlur={(event) => {
                  if (line.id === current) {
                    caretRef.current = event.currentTarget.selectionStart
                  }
                }}
                onChange={(event) => {
                  typed(line, event.currentTarget)
                }}
                onKeyDown={(event) => {
                  keyed(event, line)
                }}
                onPaste={(event) => {
                  pasted(event, line)
                }}
              />
            </li>
          )
        })}
      </ul>
      <div
        role="group"
        aria-label={t("roadmaps.edit.details.selected")}
        className="flex flex-wrap items-center gap-1.5"
        // Not every browser moves focus to a button pressed with a pointer (Safari),
        // so the text may never blur: the caret is read before the button acts (S23).
        onPointerDown={() => {
          const field = selected && fieldsRef.current.get(selected.id)
          if (field && field === document.activeElement) {
            caretRef.current = field.selectionStart
          }
        }}
      >
        {ACTIONS.filter(({ iconOnly }) => !iconOnly).map(actionButton)}
        {/* The three shown as icons wrap together where the card is narrow. */}
        <span className="flex gap-1.5">
          {ACTIONS.filter(({ iconOnly }) => iconOnly).map(actionButton)}
        </span>
      </div>
      <p className="text-body-xs text-muted-foreground">
        {t("roadmaps.edit.details.keys")}
      </p>
      <OpeningFieldStatus serial={said?.serial} text={text} quiet={!loud}>
        {message?.kind === "removed" && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              undoRemove(message)
            }}
          >
            {t("roadmaps.edit.details.undoRemove")}{" "}
            <span className="sr-only">
              {t("roadmaps.edit.details.undoRemoveSubject", {
                detail: message.detail,
              })}
            </span>
          </Button>
        )}
      </OpeningFieldStatus>
    </>
  )
}
