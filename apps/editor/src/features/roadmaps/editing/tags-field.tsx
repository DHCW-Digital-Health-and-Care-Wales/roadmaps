import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react"
import { useTranslation } from "react-i18next"

import { useWritten } from "../hooks/use-content"
import {
  addTags,
  NO_DRAFT,
  offeredTags,
  renameTag,
  settleTags,
  type TagInUse,
  type TagNote,
  type TagsDraft,
} from "./item-tags"
import { OpeningField } from "./opening-field"
import { TagList } from "./tag-list"
import {
  TagAddInput,
  TagRowsList,
  TagsStatusLine,
  TagSuggestionsList,
} from "./tags-editor-sections"
import {
  type SaidTags,
  tagsChangeMessage,
  type TagsMessage,
  tagsNotesText,
} from "./tags-messages"
import { useRowIcons } from "./use-row-icons"

export interface TagsFieldProps {
  label: ReactNode
  /** The item's tags as the form opened, in order. */
  initial: readonly string[]
  /** The tags the roadmap's other items carry, to offer (S3). */
  inUse: readonly TagInUse[]
  /**
   * Called with the tags confirming the form would keep, whenever they change: those
   * shown, with a name still being changed and the text typed but not yet added
   * (S8, S15).
   */
  onChange: (tags: readonly string[]) => void
  /** What is wrong with the tags, as an instruction (STY-155 S2). */
  error?: string | undefined
  /** The field's button, which the form focuses when the tags keep it open. */
  ref?: Ref<HTMLButtonElement> | undefined
}

/**
 * An item's tags in its edit form (STY-037): shut, they show on one line beside "Change
 * tags", or "Add tags" for none (S19); open, each is a row with Rename and Remove, over
 * a field for a new tag and the roadmap's other tags as buttons (design B, D11).
 * Shutting keeps what is half done, as confirming the form does.
 */
export function TagsField({
  label,
  initial,
  inUse,
  onChange,
  error,
  ref,
}: TagsFieldProps) {
  const { t } = useTranslation()
  // The tags being edited are the English ones.
  const written = useWritten()
  const [tags, setTags] = useState(initial)
  const [draft, setDraft] = useState(NO_DRAFT)
  // What shutting the field did not keep as typed, said until the tags next change.
  const [shutNotes, setShutNotes] = useState<readonly TagNote[]>([])
  const apply = (nextTags: readonly string[], nextDraft: TagsDraft) => {
    setTags(nextTags)
    setDraft(nextDraft)
    setShutNotes([])
    onChange(settleTags(nextTags, nextDraft, inUse).tags)
  }
  // What is half done is kept in the roadmap's spelling (S21), which another item's
  // tags, confirmed meanwhile, may have changed: the form is told what it now keeps.
  const keepInStep = useEffectEvent(() => {
    if (draft !== NO_DRAFT) onChange(settleTags(tags, draft, inUse).tags)
  })
  useEffect(() => {
    keepInStep()
  }, [inUse])

  return (
    <OpeningField
      ref={ref}
      label={label}
      subject={t("roadmaps.edit.tags.subject")}
      error={error}
      summary={
        tags.length > 0 ? (
          <TagList
            tags={tags.map((name) => ({ ...written(name, "en"), name }))}
          />
        ) : null
      }
      none={t("roadmaps.edit.tags.none")}
      // Describes the button, which takes focus as the field shuts, so it is announced
      // (S11): the editor's own status line goes with the editor.
      hint={shutNotes.length > 0 ? tagsNotesText(shutNotes, t) : undefined}
      onShut={() => {
        // What confirming the form would keep, now shown as the field's tags.
        const settled = settleTags(tags, draft, inUse)
        setTags(settled.tags)
        setDraft(NO_DRAFT)
        setShutNotes(settled.notes)
        onChange(settled.tags)
      }}
    >
      {(focusOnOpen) => (
        <TagsEditor
          tags={tags}
          draft={draft}
          inUse={inUse}
          focusOnOpen={focusOnOpen}
          onApply={apply}
        />
      )}
    </OpeningField>
  )
}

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
function TagsEditor({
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
  const [said, setSaid] = useState<SaidTags | null>(null)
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
      {anyOffered && (
        <TagSuggestionsList
          elsewhereId={elsewhereId}
          offered={offered}
          typed={typed}
          offersRef={offersRef}
          onOfferClick={(tag, index) => {
            add(tag)
            focusControl(offersRef, "offer", index)
          }}
        />
      )}
    </>
  )
}
