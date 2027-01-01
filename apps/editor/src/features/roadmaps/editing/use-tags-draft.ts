import { useEffect, useEffectEvent, useState } from "react"

import {
  matchLateTags,
  NO_DRAFT,
  settleTags,
  type TagChoices,
  type TagNote,
  type TagsDraft,
  tagsSharing,
} from "./item-tags"

/** What the field says of its tags, and whether it came of the tenant's tags being read. */
interface FieldNotes {
  readonly notes: readonly TagNote[]
  readonly late: boolean
}

const NO_NOTES: FieldNotes = { notes: [], late: false }

export interface TagsDraftState {
  readonly tags: readonly string[]
  readonly draft: TagsDraft
  /**
   * What shutting the field, or the tenant's tags read since, did not keep as typed, until
   * the tags next change.
   */
  readonly fieldNotes: FieldNotes
  /**
   * The tags `name` may mean, one of which must be chosen before the form is confirmed
   * (STY-317 D3): none for a tag the field opened with.
   */
  readonly sharing: (name: string) => readonly string[]
  readonly apply: (tags: readonly string[], draft: TagsDraft) => void
  /** Keeps what is half done, as confirming the form does. */
  readonly shut: () => void
}

/**
 * The tags a Tags field edits and what is half done in it, telling the form what
 * confirming it would keep. A Welsh name typed before the tenant's tags are read becomes
 * the tag that has it once they are (STY-317 S8).
 */
export function useTagsDraft(
  initial: readonly string[],
  choices: TagChoices,
  onChange: (tags: readonly string[]) => void,
): TagsDraftState {
  const [opened] = useState(initial)
  const [tags, setTags] = useState(initial)
  const [draft, setDraft] = useState(NO_DRAFT)
  const [fieldNotes, setFieldNotes] = useState(NO_NOTES)
  /** What confirming the form would keep. */
  const settle = (tags: readonly string[], draft: TagsDraft) => {
    const settled = settleTags(tags, draft, choices)
    const late = matchLateTags(settled.tags, opened, choices)
    return { tags: late.tags, notes: [...settled.notes, ...late.notes] }
  }
  // Adjusting state while rendering, as React documents for state that follows props.
  const { renaming } = draft
  const held = renaming ? tags[renaming.index] : undefined
  const late = matchLateTags(tags, opened, choices, held)
  if (late.notes.length > 0) {
    setTags(late.tags)
    if (renaming && held !== undefined) {
      const index = late.tags.indexOf(held)
      setDraft({ ...draft, renaming: { ...renaming, index } })
    }
    setFieldNotes({ notes: late.notes, late: true })
  }
  // What is half done is kept in the spelling in use (S21), which another item's tags,
  // confirmed meanwhile, or the tenant's, read since, may have changed: the form is told
  // what it now keeps.
  const keepInStep = useEffectEvent(() => {
    if (draft !== NO_DRAFT || fieldNotes.late) {
      onChange(settle(tags, draft).tags)
    }
  })
  useEffect(() => {
    keepInStep()
  }, [choices, fieldNotes])

  return {
    tags,
    draft,
    fieldNotes,
    sharing: (name) => tagsSharing(name, opened, choices),
    apply: (nextTags, nextDraft) => {
      setTags(nextTags)
      setDraft(nextDraft)
      if (nextTags !== tags) setFieldNotes(NO_NOTES)
      onChange(settle(nextTags, nextDraft).tags)
    },
    shut: () => {
      const settled = settle(tags, draft)
      setTags(settled.tags)
      setDraft(NO_DRAFT)
      setFieldNotes({ notes: settled.notes, late: false })
      onChange(settled.tags)
    },
  }
}
