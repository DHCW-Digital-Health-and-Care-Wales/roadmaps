import { type RefObject, useId, useLayoutEffect, useRef, useState } from "react"

import {
  addTags,
  NO_DRAFT,
  offeredTags,
  renameTag,
  type TagInUse,
  type TagsDraft,
} from "./item-tags"
import {
  TagAddInput,
  TagRowsList,
  TagsStatusLine,
  TagSuggestionsList,
} from "./tags-editor-sections"
import { tagsChangeMessage, type TagsMessage } from "./tags-messages"
import { useRowIcons } from "./use-row-icons"

interface TagsEditorProps {
  tags: readonly string[]
  draft: TagsDraft
  inUse: readonly TagInUse[]
  /** The `ref` of "Add a tag", which takes focus as the field opens. */
  focusOnOpen: (control: HTMLElement | null) => void
  onApply: (tags: readonly string[], draft: TagsDraft) => void
}

/**
 * The open Tags field's controls. Every control first keeps a name still being changed
 * (S15); each addition, removal and refusal is said in a status line (S11); focus stays
 * in the field, on the control that takes the place of the one used.
 */
export function TagsEditor({
  tags,
  draft,
  inUse,
  focusOnOpen,
  onApply,
}: TagsEditorProps) {
  const id = useId()
  const addId = `${id}-add`
  const elsewhereId = `${id}-elsewhere`
  // Numbered, so a message said twice running is still a new one.
  const [said, setSaid] = useState<{
    serial: number
    message: TagsMessage
  } | null>(null)
  const say = (message: TagsMessage | null) => {
    setSaid((last) => message && { serial: (last?.serial ?? 0) + 1, message })
  }
  const rowsRef = useRef<HTMLUListElement>(null)
  const offersRef = useRef<HTMLUListElement>(null)
  const renameFieldRef = useRef<HTMLInputElement>(null)
  const icons = useRowIcons(rowsRef, tags)

  // Focus is moved once the change that asked for it has been drawn.
  const focusNextRef = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    focusNextRef.current?.()
    focusNextRef.current = null
  })
  const addField = () => document.getElementById(addId)
  const focusControl = (
    list: RefObject<HTMLUListElement | null>,
    control: "rename" | "remove" | "offer",
    index: number,
  ) => {
    focusNextRef.current = () => {
      const controls = list.current?.querySelectorAll<HTMLElement>(
        `[data-tag-control="${control}"]`,
      )
      const at = Math.min(index, (controls?.length ?? 0) - 1)
      ;(controls?.[at] ?? addField())?.focus()
    }
  }

  /** The tags with a name still being changed kept, as every control first does. */
  const renamed = () =>
    draft.renaming
      ? renameTag(tags, draft.renaming.index, draft.renaming.name, inUse).tags
      : tags

  const add = (text: string) => {
    const result = addTags(renamed(), text, inUse)
    onApply(result.tags, NO_DRAFT)
    say(tagsChangeMessage(result.notes, result.added))
  }
  const remove = (tag: string) => {
    const kept = renamed()
    const index = kept.indexOf(tag)
    if (index < 0) return
    onApply(
      kept.filter((_, at) => at !== index),
      { ...draft, renaming: null },
    )
    say({ kind: "removed", tag, index })
    focusControl(rowsRef, "remove", index)
  }
  const undoRemove = (tag: string, index: number) => {
    const at = Math.min(index, tags.length)
    onApply([...tags.slice(0, at), tag, ...tags.slice(at)], draft)
    say({ kind: "putBack", tag })
    focusControl(rowsRef, "remove", at)
  }
  const startRename = (tag: string) => {
    const kept = renamed()
    const index = kept.indexOf(tag)
    if (index < 0) return
    onApply(kept, { ...draft, renaming: { index, name: tag } })
    // An Undo would put a tag back among tags that have changed since.
    say(null)
    focusNextRef.current = () => {
      renameFieldRef.current?.focus()
      renameFieldRef.current?.select()
    }
  }
  const finishRename = (keep: boolean) => {
    if (!draft.renaming) return
    const { index, name } = draft.renaming
    const result = keep
      ? renameTag(tags, index, name, inUse)
      : { tags, notes: [] }
    onApply(result.tags, { ...draft, renaming: null })
    say(tagsChangeMessage(result.notes))
    focusControl(rowsRef, "rename", index)
  }

  const typed = draft.adding.replace(/\s+/g, " ").trim()
  const offered = offeredTags(inUse, tags, draft.adding)
  const anyOffered = offeredTags(inUse, tags, "").length > 0

  return (
    <>
      <TagRowsList
        tags={tags}
        renaming={draft.renaming}
        icons={icons}
        rowsRef={rowsRef}
        renameFieldRef={renameFieldRef}
        onRenameChange={(index, name) => {
          onApply(tags, { ...draft, renaming: { index, name } })
        }}
        onFinishRename={finishRename}
        onStartRename={startRename}
        onRemove={remove}
      />
      <TagAddInput
        addId={addId}
        adding={draft.adding}
        typed={typed}
        focusOnOpen={focusOnOpen}
        onTyping={(value) => {
          onApply(tags, { ...draft, adding: value })
        }}
        onAdd={add}
        onFocusAdd={() => {
          addField()?.focus()
        }}
      />
      <TagsStatusLine said={said} onUndoRemove={undoRemove} />
      <TagSuggestionsList
        elsewhereId={elsewhereId}
        anyOffered={anyOffered}
        offered={offered}
        typed={typed}
        offersRef={offersRef}
        onOfferClick={(tag, index) => {
          add(tag)
          focusControl(offersRef, "offer", index)
        }}
      />
    </>
  )
}
