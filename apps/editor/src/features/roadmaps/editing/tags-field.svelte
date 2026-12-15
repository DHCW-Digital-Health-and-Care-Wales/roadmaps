<script lang="ts">
  import type { TFunction } from "i18next"
  import { type Snippet, untrack } from "svelte"

  import { useTranslation } from "@/i18n"

  import { useWritten } from "../hooks/use-content.svelte.ts"
  import {
    NO_DRAFT,
    settleTags,
    type TagInUse,
    type TagNote,
    type TagsDraft,
  } from "./item-tags"
  import OpeningField from "./opening-field.svelte"
  import TagList from "./tag-list.svelte"
  import TagsEditor from "./tags-editor.svelte"

  interface TagsFieldProps {
    label: string | Snippet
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
    ref?: HTMLButtonElement | null | undefined
  }

  /** What the field says of tags not kept as typed. */
  function notesText(notes: readonly TagNote[], t: TFunction): string {
    return notes
      .map(({ kind, typed, tag }) =>
        t(`roadmaps.edit.tags.notes.${kind}`, { typed, tag }),
      )
      .join(" ")
  }

  /**
   * An item's tags in its edit form (STY-037): shut, they show on one line beside "Change
   * tags", or "Add tags" for none (S19); open, each is a row with Rename and Remove, over
   * a field for a new tag and the roadmap's other tags as buttons (design B, D11).
   * Shutting keeps what is half done, as confirming the form does.
   */
  let {
    label,
    initial,
    inUse,
    onChange,
    error,
    ref = $bindable(null),
  }: TagsFieldProps = $props()

  const translation = useTranslation()
  // The tags being edited are the English ones.
  const written = useWritten()
  let tags = $state.raw<readonly string[]>(untrack(() => initial))
  let draft = $state.raw<TagsDraft>(NO_DRAFT)
  // What shutting the field did not keep as typed, said until the tags next change.
  let shutNotes = $state.raw<readonly TagNote[]>([])

  const apply = (nextTags: readonly string[], nextDraft: TagsDraft) => {
    tags = nextTags
    draft = nextDraft
    shutNotes = []
    onChange(settleTags(nextTags, nextDraft, inUse).tags)
  }

  // What is half done is kept in the roadmap's spelling (S21), which another item's
  // tags, confirmed meanwhile, may have changed: the form is told what it now keeps.
  $effect(() => {
    const currentInUse = inUse
    untrack(() => {
      if (draft !== NO_DRAFT) {
        onChange(settleTags(tags, draft, currentInUse).tags)
      }
    })
  })
</script>

{#snippet tagSummary()}
  <TagList tags={tags.map((name) => ({ ...written(name, "en"), name }))} />
{/snippet}

<OpeningField
  bind:ref
  {label}
  subject={translation.t("roadmaps.edit.tags.subject")}
  {error}
  summary={tags.length > 0 ? tagSummary : null}
  none={translation.t("roadmaps.edit.tags.none")}
  hint={shutNotes.length > 0 ? notesText(shutNotes, translation.t) : undefined}
  onShut={() => {
    // What confirming the form would keep, now shown as the field's tags.
    const settled = settleTags(tags, draft, inUse)
    tags = settled.tags
    draft = NO_DRAFT
    shutNotes = settled.notes
    onChange(settled.tags)
  }}
>
  {#snippet children(focusOnOpen)}
    <TagsEditor {tags} {draft} {inUse} {focusOnOpen} onApply={apply} />
  {/snippet}
</OpeningField>
