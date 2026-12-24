import { CheckIcon, PencilIcon, Trash2Icon, XIcon } from "lucide-react"
import type { TFunction } from "i18next"
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type Ref,
} from "react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { collapseWhiteSpace } from "@/lib/text"

import { useWritten } from "../hooks/use-content"
import {
  addTags,
  asOneName,
  endsATag,
  NO_DRAFT,
  renameTag,
  settleTags,
  type TagChoices,
  type TagNote,
  type TagsDraft,
} from "./item-tags"
import { OpeningField, OpeningFieldStatus } from "./opening-field"
import { TagList } from "./tag-list"
import { TagOffers } from "./tag-offers"
import { RowButton, RowProbe } from "./tag-row-buttons"
import { useRowIcons } from "./use-row-icons"

export interface TagsFieldProps {
  label: ReactNode
  /** The item's tags as the form opened, in order. */
  initial: readonly string[]
  /** The tags to offer, and to take spellings from (S3, STY-253 S1). */
  choices: TagChoices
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
 * a field for a new tag and other tags in use as buttons (design B, D11).
 * Shutting keeps what is half done, as confirming the form does.
 */
export function TagsField({
  label,
  initial,
  choices,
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
    onChange(settleTags(nextTags, nextDraft, choices).tags)
  }
  // What is half done is kept in the spelling in use (S21), which another item's tags,
  // confirmed meanwhile, or the tenant's, read since, may have changed: the form is told
  // what it now keeps.
  const keepInStep = useEffectEvent(() => {
    if (draft !== NO_DRAFT) onChange(settleTags(tags, draft, choices).tags)
  })
  useEffect(() => {
    keepInStep()
  }, [choices])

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
      hint={
        shutNotes.length > 0
          ? notesText(shutNotes, choices.scope, t)
          : undefined
      }
      onShut={() => {
        // What confirming the form would keep, now shown as the field's tags.
        const settled = settleTags(tags, draft, choices)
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
          choices={choices}
          focusOnOpen={focusOnOpen}
          onApply={apply}
        />
      )}
    </OpeningField>
  )
}

/** What the editor says of a change; `added` and `putBack` reach assistive technology only. */
type Message =
  | {
      readonly kind: "notes"
      readonly notes: readonly TagNote[]
      /** Tags added by the same change, said first (S11). */
      readonly added: readonly string[]
    }
  | { readonly kind: "added"; readonly tags: readonly string[] }
  | { readonly kind: "removed"; readonly tag: string; readonly index: number }
  | { readonly kind: "putBack"; readonly tag: string }

interface TagsEditorProps {
  tags: readonly string[]
  draft: TagsDraft
  choices: TagChoices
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
  choices,
  focusOnOpen,
  onApply,
}: TagsEditorProps) {
  const { t } = useTranslation()
  const written = useWritten()
  const id = useId()
  const addId = `${id}-add`
  // Numbered, so a message said twice running is still a new one.
  const [said, setSaid] = useState<{
    serial: number
    message: Message
  } | null>(null)
  const say = (message: Message | null) => {
    setSaid((last) => message && { serial: (last?.serial ?? 0) + 1, message })
  }
  const rowsRef = useRef<HTMLUListElement>(null)
  const offersRef = useRef<HTMLDivElement>(null)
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
    list: RefObject<HTMLElement | null>,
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
      ? renameTag(tags, draft.renaming.index, draft.renaming.name, choices).tags
      : tags
  const sayChange = (
    notes: readonly TagNote[],
    added: readonly string[] = [],
  ) => {
    if (notes.length > 0) say({ kind: "notes", notes, added })
    else say(added.length > 0 ? { kind: "added", tags: added } : null)
  }

  const add = (text: string) => {
    const result = addTags(renamed(), text, choices)
    onApply(result.tags, NO_DRAFT)
    sayChange(result.notes, result.added)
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
      ? renameTag(tags, index, name, choices)
      : { tags, notes: [] }
    onApply(result.tags, { ...draft, renaming: null })
    sayChange(result.notes)
    focusControl(rowsRef, "rename", index)
  }

  const typed = collapseWhiteSpace(draft.adding)
  /** Adds an offered tag, `index` among all those shown, in either group. */
  const choose = (tag: string, index: number) => {
    add(tag)
    if (choices.scope === "tenant" && typed !== "") {
      // Adding it cleared the text that narrowed the offers, so others take its place:
      // back to typing the next one (STY-253 D6).
      focusNextRef.current = () => addField()?.focus()
    } else {
      focusControl(offersRef, "offer", index)
    }
  }
  const message = said?.message
  const text = message ? messageText(message, choices.scope, t) : ""
  const quiet = message?.kind === "added" || message?.kind === "putBack"

  return (
    <>
      {tags.length > 0 && (
        <ul
          ref={rowsRef}
          aria-label={t("roadmaps.edit.tags.onItem")}
          className="relative flex flex-col border-b border-border"
        >
          {tags.map((tag, index) => (
            <li
              key={tag}
              className="flex items-center justify-between gap-2 border-t border-border py-2"
            >
              {draft.renaming?.index === index ? (
                <>
                  <Input
                    ref={renameFieldRef}
                    aria-label={t("roadmaps.edit.tags.renameField", { tag })}
                    value={draft.renaming.name}
                    autoComplete="off"
                    autoCapitalize="off"
                    className="flex-1"
                    onChange={(event) => {
                      onApply(tags, {
                        ...draft,
                        renaming: { index, name: event.target.value },
                      })
                    }}
                    onPaste={(event) => {
                      // A one-line field drops a pasted line break, joining the words
                      // it parted: here it reads as a space, as a comma does (S7).
                      const pasted = event.clipboardData.getData("text")
                      if (!endsATag(pasted)) return
                      event.preventDefault()
                      onApply(tags, {
                        ...draft,
                        renaming: {
                          index,
                          name: withPasted(
                            event.currentTarget,
                            asOneName(pasted),
                          ),
                        },
                      })
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" && event.key !== "Escape") {
                        return
                      }
                      // Neither confirms the form nor closes its dialog (S15).
                      event.preventDefault()
                      event.stopPropagation()
                      finishRename(event.key === "Enter")
                    }}
                  />
                  <div className="flex shrink-0 gap-2">
                    <RowButton
                      icons={icons}
                      Icon={CheckIcon}
                      word={t("roadmaps.edit.tags.update")}
                      subject={tag}
                      onClick={() => {
                        finishRename(true)
                      }}
                    />
                    <RowButton
                      icons={icons}
                      Icon={XIcon}
                      word={t("roadmaps.edit.tags.cancelRename")}
                      subject={t("roadmaps.edit.tags.cancelRenameSubject", {
                        tag,
                      })}
                      onClick={() => {
                        finishRename(false)
                      }}
                    />
                  </div>
                </>
              ) : (
                <>
                  <Badge
                    lang={written(tag, "en").lang}
                    className="min-w-0 shrink justify-start text-left"
                  >
                    {tag}
                  </Badge>
                  <div className="flex shrink-0 gap-2">
                    <RowButton
                      icons={icons}
                      Icon={PencilIcon}
                      word={t("roadmaps.edit.tags.rename")}
                      subject={tag}
                      data-tag-control="rename"
                      onClick={() => {
                        startRename(tag)
                      }}
                    />
                    <RowButton
                      icons={icons}
                      Icon={Trash2Icon}
                      word={t("roadmaps.edit.tags.remove")}
                      subject={tag}
                      data-tag-control="remove"
                      onClick={() => {
                        remove(tag)
                      }}
                    />
                  </div>
                </>
              )}
            </li>
          ))}
          <RowProbe
            tags={tags}
            words={[
              t("roadmaps.edit.tags.rename"),
              t("roadmaps.edit.tags.remove"),
            ]}
          />
        </ul>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={addId} size="sm">
          {t("roadmaps.edit.tags.add")}
        </Label>
        <div className="flex gap-2">
          <Input
            ref={focusOnOpen}
            id={addId}
            value={draft.adding}
            autoComplete="off"
            autoCapitalize="off"
            onChange={(event) => {
              const { value } = event.target
              // A comma ends a tag, however it was typed (S7).
              if (endsATag(value)) add(value)
              else onApply(tags, { ...draft, adding: value })
            }}
            onPaste={(event) => {
              // A one-line field drops a pasted line break, which ends a tag too.
              const pasted = event.clipboardData.getData("text")
              if (!endsATag(pasted)) return
              event.preventDefault()
              add(withPasted(event.currentTarget, pasted))
            }}
            onKeyDown={(event) => {
              // With nothing typed, Enter confirms the form, as in its other fields.
              if (event.key !== "Enter" || typed === "") return
              event.preventDefault()
              add(draft.adding)
            }}
          />
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              if (typed !== "") add(draft.adding)
              addField()?.focus()
            }}
          >
            {t("roadmaps.edit.tags.addButton")}{" "}
            <span className="sr-only">
              {t("roadmaps.edit.tags.addButtonSubject")}
            </span>
          </Button>
        </div>
      </div>
      <OpeningFieldStatus
        serial={said?.serial}
        text={text}
        quiet={text === "" || quiet}
      >
        {message?.kind === "removed" && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              undoRemove(message.tag, message.index)
            }}
          >
            {t("roadmaps.edit.tags.undoRemove")}{" "}
            <span className="sr-only">
              {t("roadmaps.edit.tags.undoRemoveSubject", { tag: message.tag })}
            </span>
          </Button>
        )}
      </OpeningFieldStatus>
      <TagOffers
        ref={offersRef}
        choices={choices}
        tags={tags}
        typed={typed}
        onChoose={choose}
      />
    </>
  )
}

/** `input`'s text with `pasted` where the browser would put it: over the selection, at the caret. */
function withPasted(input: HTMLInputElement, pasted: string): string {
  const { value, selectionStart, selectionEnd } = input
  const start = selectionStart ?? value.length
  return value.slice(0, start) + pasted + value.slice(selectionEnd ?? start)
}

/** The copy for each note where a spelling can only be another item's on the roadmap. */
const ROADMAP_NOTES = {
  repeat: "repeat",
  respelt: "respelt",
  respeltRename: "respeltRename",
  merged: "merged",
} as const satisfies Record<TagNote["kind"], string>

/** And where it may be the tenant's, on no other item here (STY-253 D3). */
const TENANT_NOTES = {
  ...ROADMAP_NOTES,
  respelt: "respeltInUse",
  respeltRename: "respeltRenameInUse",
} as const satisfies Record<TagNote["kind"], string>

/** What the field says of tags not kept as typed. */
function notesText(
  notes: readonly TagNote[],
  scope: TagChoices["scope"],
  t: TFunction,
): string {
  const copy = scope === "tenant" ? TENANT_NOTES : ROADMAP_NOTES
  return notes
    .map(({ kind, typed, tag }) =>
      t(`roadmaps.edit.tags.notes.${copy[kind]}`, { typed, tag }),
    )
    .join(" ")
}

/** What the status line says for `message`. */
function messageText(
  message: Message,
  scope: TagChoices["scope"],
  t: TFunction,
): string {
  switch (message.kind) {
    case "notes":
      return [
        ...(message.added.length > 0
          ? [t("roadmaps.edit.tags.added", { tags: message.added.join(", ") })]
          : []),
        notesText(message.notes, scope, t),
      ].join(" ")
    case "added":
      return t("roadmaps.edit.tags.added", { tags: message.tags.join(", ") })
    case "removed":
      return t("roadmaps.edit.tags.removed", { tag: message.tag })
    case "putBack":
      return t("roadmaps.edit.tags.putBack", { tag: message.tag })
  }
}
