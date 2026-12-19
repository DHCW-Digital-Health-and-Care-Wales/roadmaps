import {
  useEffect,
  useEffectEvent,
  useState,
  type ReactNode,
  type Ref,
} from "react"
import { useTranslation } from "react-i18next"

import { useWritten } from "../hooks/use-content"
import {
  NO_DRAFT,
  settleTags,
  type TagInUse,
  type TagNote,
  type TagsDraft,
} from "./item-tags"
import { OpeningField } from "./opening-field"
import { TagList } from "./tag-list"
import { TagsEditor } from "./tags-editor"
import { tagsNotesText } from "./tags-messages"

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
