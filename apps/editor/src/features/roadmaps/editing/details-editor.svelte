<script lang="ts">
  import {
    ArrowDown,
    ArrowUp,
    ListIndentDecrease,
    ListIndentIncrease,
    Trash,
    type LucideIcon,
  } from "@lucide/svelte"
  import { onMount, untrack } from "svelte"

  import { Button } from "@/components/ui/button"
  import {
    type DetailLine,
    detailText,
    shiftedDetails,
    withoutDetail,
  } from "@/domain/roadmap/item-details"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import {
    detailName,
    type DetailsMessage,
    detailsMessageText,
  } from "./details-messages"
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

  /** Where focus goes once a change is drawn: a detail's text, the caret at `caret`. */
  interface FocusTarget {
    readonly id: number
    readonly caret: number
  }

  type ActionName = "moveOut" | "moveIn" | "moveUp" | "moveDown" | "remove"

  interface ActionSpec {
    readonly name: ActionName
    readonly Icon: LucideIcon
    readonly iconOnly: boolean
  }

  const BLANK: DetailLine = { text: "", level: 0 }

  /** The buttons under the list, in order; the last three show as icons. */
  const ACTIONS: readonly ActionSpec[] = [
    { name: "moveOut", Icon: ListIndentDecrease, iconOnly: false },
    { name: "moveIn", Icon: ListIndentIncrease, iconOnly: false },
    { name: "moveUp", Icon: ArrowUp, iconOnly: true },
    { name: "moveDown", Icon: ArrowDown, iconOnly: true },
    { name: "remove", Icon: Trash, iconOnly: true },
  ]

  const WORD_ACTIONS = ACTIONS.filter(({ iconOnly }) => !iconOnly)
  const ICON_ACTIONS = ACTIONS.filter(({ iconOnly }) => iconOnly)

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
  const { lines, current, onOpened, onSelect, onApply }: DetailsEditorProps =
    $props()

  const translation = useTranslation()
  // Numbered, so a message said twice running is still a new one.
  let said = $state.raw<{ serial: number; message: DetailsMessage } | null>(
    null,
  )
  const say = (message: DetailsMessage | null) => {
    said = message ? { serial: (said?.serial ?? 0) + 1, message } : null
  }

  const fields: Record<number, HTMLTextAreaElement | undefined> = {}
  // Where the caret was in the current detail when focus last left its text (S23).
  let caret = 0
  let opened = false

  // Focus is moved once the change that asked for it has been drawn.
  let pendingFocus = $state.raw<FocusTarget | null>(null)
  const place = ({ id, caret: at }: FocusTarget) => {
    const field = fields[id]
    field?.focus()
    field?.setSelectionRange(at, at)
  }

  function registerField(id: number) {
    return (node: HTMLTextAreaElement) => {
      fields[id] = node
      untrack(() => {
        if (!opened && id === current) {
          opened = true
          place({ id, caret: node.value.length })
          onOpened()
        } else if (pendingFocus?.id === id) {
          const target = pendingFocus
          pendingFocus = null
          place(target)
        }
      })
      return () => {
        if (fields[id] === node) fields[id] = undefined
      }
    }
  }

  $effect(() => {
    const target = pendingFocus
    if (!target) return
    if (!fields[target.id]) return
    pendingFocus = null
    place(target)
  })

  // Fallback when opened with an empty list so `onOpened` still runs.
  // When lines exist, `registerField` focuses `current` and calls `onOpened()` as soon
  // as the `<textarea>` attaches (Svelte 5 runs `onMount` before template attachments).
  onMount(() => {
    if (!opened && lines.length === 0) {
      opened = true
      onOpened()
    }
  })

  const indexOf = (id: number) => lines.findIndex((line) => line.id === id)
  const parentText = (list: readonly EditorLine[], index: number) =>
    parentOf(list, index)?.text ?? null

  /** Keeps a changed list, says it, and puts focus where the change leaves it. */
  const change = (
    next: readonly EditorLine[],
    selectedId: number,
    message: DetailsMessage | null,
    focus?: FocusTarget,
  ) => {
    onApply(next, selectedId)
    say(message)
    if (focus) pendingFocus = focus
  }
  const refuse = (whyReason: Refusal, focus?: FocusTarget) => {
    say({ kind: "refused", why: whyReason })
    if (focus) place(focus)
  }

  const moveIn = (index: number, id: number, focus?: FocusTarget) => {
    const whyReason = whyNotIn(lines, index)
    if (whyReason) {
      refuse(whyReason, focus)
      return
    }
    const next = shiftedDetails(lines, index, 1)
    change(
      next,
      id,
      { kind: "movedIn", parent: parentText(next, index) },
      focus,
    )
  }
  const moveOut = (index: number, id: number, focus?: FocusTarget) => {
    const whyReason = whyNotOut(lines, index)
    if (whyReason) {
      refuse(whyReason, focus)
      return
    }
    const next = shiftedDetails(lines, index, -1)
    change(
      next,
      id,
      { kind: "movedOut", parent: parentText(next, index) },
      focus,
    )
  }
  const move = (
    index: number,
    id: number,
    kind: "movedUp" | "movedDown",
    focus?: FocusTarget,
  ) => {
    const whyReason = (kind === "movedUp" ? whyNotUp : whyNotDown)(lines, index)
    if (whyReason) {
      refuse(whyReason, focus)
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
    const after = next[index] ?? next[index - 1] ?? identify(BLANK)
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
  const undoRemove = (msg: DetailsMessage & { kind: "removed" }) => {
    const put = msg.before.find(({ id }) => id === msg.id)
    change(
      msg.before,
      msg.id,
      { kind: "putBack", detail: msg.detail },
      { id: msg.id, caret: put?.text.length ?? 0 },
    )
  }

  const typed = (line: EditorLine, field: HTMLTextAreaElement) => {
    const index = indexOf(line.id)
    const result = typedInto(lines, index, field.value)
    const caretAt = Math.max(0, field.selectionStart - result.lead)
    // Svelte only writes `field.value` when `line.text` changes from its prior reactive
    // value, so stripping a leading bullet on a blank line (`""` -> `""`) would leave it
    // in the DOM unless we sync `field.value` explicitly.
    const nextText = result.lines[index]?.text ?? ""
    if (field.value !== nextText) field.value = nextText
    const nextMessage: DetailsMessage | null = result.refusal
      ? { kind: "refused", why: result.refusal }
      : result.nested > 0
        ? { kind: "movedIn", parent: parentText(result.lines, index) }
        : null
    change(
      result.lines,
      line.id,
      nextMessage,
      // Text dropped before the caret would otherwise leave it at the end.
      result.lead > 0 ? { id: line.id, caret: caretAt } : undefined,
    )
  }

  const keyed = (
    event: KeyboardEvent & { currentTarget: HTMLTextAreaElement },
    line: EditorLine,
  ) => {
    if (event.isComposing) return
    const field = event.currentTarget
    const index = indexOf(line.id)
    const atStart = field.selectionStart === 0 && field.selectionEnd === 0
    if (event.key === "Enter") {
      // Never a line break in a detail, nor the form confirmed from one (S8).
      event.preventDefault()
      if (detailText(line.text) === "") {
        // An empty nested detail steps back out, as a list does in a document (D17).
        if (line.level > 0) moveOut(index, line.id, { id: line.id, caret: 0 })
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
    } else if (event.key === "Backspace" && atStart) {
      if (line.level > 0) {
        event.preventDefault()
        moveOut(index, line.id, { id: line.id, caret: 0 })
      } else if (index > 0) {
        // At the top level it joins the detail above (S22).
        event.preventDefault()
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
    } else if (event.key === "ArrowUp" && atStart && index > 0) {
      const above = lines[index - 1]
      if (!above) return
      event.preventDefault()
      place({ id: above.id, caret: above.text.length })
    } else if (
      event.key === "ArrowDown" &&
      field.selectionStart === field.value.length
    ) {
      const below = lines[index + 1]
      if (!below) return
      event.preventDefault()
      place({ id: below.id, caret: 0 })
    }
  }

  /** Pasted lines become details; text on one line is pasted as the browser does it. */
  const pasted = (
    event: ClipboardEvent & { currentTarget: HTMLTextAreaElement },
    line: EditorLine,
  ) => {
    const pastedText = event.clipboardData?.getData("text") ?? ""
    if (!/[\r\n]/.test(pastedText)) return
    event.preventDefault()
    const result = pastedInto(lines, indexOf(line.id), pastedText, identify)
    const last = result?.lines[result.last]
    if (!result || !last) return
    change(
      result.lines,
      last.id,
      { kind: "added", count: result.added, limited: result.limited },
      { id: last.id, caret: last.text.length },
    )
  }

  const currentIndex = $derived(Math.max(0, indexOf(current)))
  const selected = $derived(lines[currentIndex])
  const why = $derived<Record<ActionName, Refusal | null>>({
    moveOut: whyNotOut(lines, currentIndex),
    moveIn: whyNotIn(lines, currentIndex),
    moveUp: whyNotUp(lines, currentIndex),
    moveDown: whyNotDown(lines, currentIndex),
    remove:
      lines.length === 1 && detailText(selected?.text ?? "") === ""
        ? "nothing"
        : null,
  })

  const act = (
    name: ActionName,
    event: MouseEvent & { currentTarget: HTMLButtonElement },
  ) => {
    if (!selected) return
    // Chosen with a pointer, the caret goes back to the detail's text where it was;
    // chosen with the keyboard, focus stays on the button (S23).
    const focus = event.detail > 0 ? { id: selected.id, caret } : undefined
    switch (name) {
      case "moveOut":
        moveOut(currentIndex, selected.id, focus)
        break
      case "moveIn":
        moveIn(currentIndex, selected.id, focus)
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

  const subject = $derived(detailName(selected?.text ?? "", translation.t))
  const message = $derived(said?.message)
  const text = $derived(
    message ? detailsMessageText(message, translation.t) : "",
  )
  const loud = $derived(
    message?.kind === "refused" ||
      message?.kind === "removed" ||
      (message?.kind === "added" && message.limited),
  )
</script>

{#snippet actionButton(action: ActionSpec)}
  {@const { name, Icon, iconOnly } = action}
  {@const word = translation.t(`roadmaps.edit.details.actions.${name}`)}
  <Button
    type="button"
    variant="secondary"
    size={iconOnly ? "icon-sm" : "sm"}
    title={iconOnly ? word : undefined}
    aria-disabled={why[name] !== null}
    onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
      act(name, event)
    }}
  >
    <span
      class="inline-flex items-center gap-1.5 group-aria-disabled/button:opacity-50"
    >
      <Icon aria-hidden="true" />
      <span class={cn(iconOnly && "sr-only")}>{word}</span>
    </span>
    <span class="sr-only">{subject}</span>
  </Button>
{/snippet}

<ul class="flex flex-col border-2 border-input bg-background p-1">
  {#each lines as line, index (line.id)}
    {@const parent = parentText(lines, index)}
    <li
      class={cn(
        "flex items-start gap-1.5",
        indentClasses[line.level],
        line.id === selected?.id && "bg-muted",
      )}
    >
      <span
        aria-hidden="true"
        class="mt-3.5 size-1.5 shrink-0 rounded-full bg-foreground"
      ></span>
      <textarea
        {@attach registerField(line.id)}
        rows={1}
        value={line.text}
        tabindex={line.id === selected?.id ? 0 : -1}
        aria-label={parent === null
          ? translation.t("roadmaps.edit.details.name.top", {
              position: index + 1,
              total: lines.length,
            })
          : translation.t("roadmaps.edit.details.name.nested", {
              position: index + 1,
              total: lines.length,
              parent: detailName(parent, translation.t),
            })}
        autocapitalize="sentences"
        class="field-sizing-content min-h-8 min-w-0 flex-1 resize-none rounded-none bg-transparent px-1.5 py-1 text-body wrap-anywhere text-foreground outline-none focus-visible:focus-ring"
        onfocus={() => {
          if (line.id !== current) onSelect(line.id)
        }}
        onblur={(event) => {
          if (line.id === current) {
            caret = event.currentTarget.selectionStart
          }
        }}
        oninput={(event) => {
          typed(line, event.currentTarget)
        }}
        onkeydown={(event) => {
          keyed(event, line)
        }}
        onpaste={(event) => {
          pasted(event, line)
        }}></textarea>
    </li>
  {/each}
</ul>
<div
  role="group"
  aria-label={translation.t("roadmaps.edit.details.selected")}
  class="flex flex-wrap items-center gap-1.5"
  onpointerdown={() => {
    const field = selected && fields[selected.id]
    if (field && field === document.activeElement) {
      caret = field.selectionStart
    }
  }}
>
  {#each WORD_ACTIONS as action (action.name)}
    {@render actionButton(action)}
  {/each}
  <span class="flex gap-1.5">
    {#each ICON_ACTIONS as action (action.name)}
      {@render actionButton(action)}
    {/each}
  </span>
</div>
<p class="text-body-xs text-muted-foreground">
  {translation.t("roadmaps.edit.details.keys")}
</p>
<div
  class={cn(
    "flex flex-wrap items-center gap-x-3 gap-y-1.5 text-body-xs",
    !loud && "sr-only",
  )}
>
  <p role="status">
    {#key said?.serial}
      <span>{text}</span>
    {/key}
  </p>
  {#if message?.kind === "removed"}
    {@const removedMessage = message}
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onclick={() => {
        undoRemove(removedMessage)
      }}
    >
      {translation.t("roadmaps.edit.details.undoRemove")}
      <span class="sr-only">
        {translation.t("roadmaps.edit.details.undoRemoveSubject", {
          detail: removedMessage.detail,
        })}
      </span>
    </Button>
  {/if}
</div>
