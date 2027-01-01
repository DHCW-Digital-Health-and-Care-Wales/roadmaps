import { CheckIcon, PencilIcon, Trash2Icon, XIcon } from "lucide-react"
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type Ref,
} from "react"
import { useTranslation } from "react-i18next"

import { useRescueFocus } from "@/components/layout/main-focus"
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
  sameTag,
  type TagChoices,
  type TagNote,
} from "./item-tags"
import { OpeningField, OpeningFieldStatus } from "./opening-field"
import { TagList } from "./tag-list"
import { TagOffers } from "./tag-offers"
import { RowButton, RowProbe } from "./tag-row-buttons"
import { notesText, type TagsMessage, tagsMessageText } from "./tags-messages"
import { useRowIcons } from "./use-row-icons"
import { type TagsDraftState, useTagsDraft } from "./use-tags-draft"
import { WhichTag } from "./which-tag"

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
  /** The name `error` asks about, where it is the Welsh name of several (STY-317 D3). */
  refusedName?: string | undefined
  /** The field's button, which the form focuses when the tags keep it open. */
  ref?: Ref<HTMLButtonElement> | undefined
}

/**
 * An item's tags in its edit form (STY-037): shut, they show on one line beside "Change
 * tags", or "Add tags" for none (S19); open, each is a row with Rename and Remove, over
 * a field for a new tag and other tags in use as buttons (design B, D11).
 * Shutting keeps what is half done, as confirming the form does. A tag typed by its Welsh
 * name before the organisation's tags are read becomes the one that has it once they are
 * (STY-317 S8), and a Welsh name more than one of them has is a tag to choose between them
 * for (STY-317 D3): the field says so, open or shut.
 */
export function TagsField({
  label,
  initial,
  choices,
  onChange,
  error,
  refusedName,
  ref,
}: TagsFieldProps) {
  const { t } = useTranslation()
  // The tags being edited are the English ones.
  const written = useWritten()
  const state = useTagsDraft(initial, choices, onChange)
  const { tags, fieldNotes, sharing } = state
  const notes = notesText(fieldNotes.notes, choices.scope, t)
  const toChoose = tags.filter((tag) => sharing(tag).length > 0)
  const chooseText = (typed: string) =>
    t("roadmaps.edit.tags.shared", { typed })
  const hint = [
    ...notes,
    ...toChoose.filter((name) => name !== refusedName).map(chooseText),
  ].join(" ")

  return (
    <>
      <OpeningField
        ref={ref}
        label={label}
        subject={t("roadmaps.edit.tags.subject")}
        error={error}
        summary={
          tags.length > 0 ? (
            <TagList
              tags={tags.map((name) => ({
                ...written(name, languageOf(name, sharing)),
                name,
              }))}
            />
          ) : null
        }
        none={t("roadmaps.edit.tags.none")}
        // Describes the button, which takes focus as the field shuts, so it is announced
        // (S11): the editor's own status line goes with the editor.
        hint={hint === "" ? undefined : hint}
        onShut={state.shut}
      >
        {(focusOnOpen) => (
          <TagsEditor
            {...state}
            choices={choices}
            refused={error !== undefined}
            focusOnOpen={focusOnOpen}
          />
        )}
      </OpeningField>
      {/* Focus may be elsewhere when the tenant's tags are read or a name proves to need
      choosing, so the hint alone goes unheard. Neither happens in Google Sheets mode. */}
      {choices.scope === "tenant" && (
        <p role="status" className="sr-only">
          {[
            ...(fieldNotes.late ? notes : []),
            ...toChoose.map(chooseText),
          ].join(" ")}
        </p>
      )}
    </>
  )
}

interface TagsEditorProps extends Pick<
  TagsDraftState,
  "tags" | "draft" | "sharing" | "apply"
> {
  choices: TagChoices
  /** Whether the tags, or what is half done, kept the form open. */
  refused: boolean
  /** The `ref` of "Add a tag", which takes focus as the field opens. */
  focusOnOpen: (control: HTMLElement | null) => void
}

/**
 * The open Tags field's controls. Every control first keeps a name still being changed
 * (S15); each addition, removal and refusal is said in a status line (S11); focus stays
 * in the field, on the control that takes the place of the one used.
 */
function TagsEditor({
  tags,
  draft,
  sharing,
  apply,
  choices,
  refused,
  focusOnOpen,
}: TagsEditorProps) {
  const { t } = useTranslation()
  const written = useWritten()
  const id = useId()
  const addId = `${id}-add`
  // Numbered, so a message said twice running is still a new one.
  const [said, setSaid] = useState<{
    serial: number
    message: TagsMessage
  } | null>(null)
  const say = (message: TagsMessage | null) => {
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
  // The tenant's tags, read while the field is open, can take a row or an offer from under
  // the focus on it (STY-317 S8).
  const controlsRef = useRef<HTMLDivElement>(null)
  useRescueFocus(controlsRef, () => addField())
  const focusControl = (
    list: RefObject<HTMLElement | null>,
    control: "remove" | "offer",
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

  /** Focuses a row's choice of tags, where it has one (STY-317 D3), or its Rename. */
  const focusRow = (index: number) => {
    focusNextRef.current = () => {
      const renames = rowsRef.current?.querySelectorAll<HTMLElement>(
        '[data-tag-control="rename"]',
      )
      const rename = renames?.[Math.min(index, renames.length - 1)]
      const choice = rename
        ?.closest("li")
        ?.querySelector<HTMLElement>('[data-tag-control="choice"]')
      ;(choice ?? rename ?? addField())?.focus()
    }
  }

  /** The tags with a name still being changed kept, as every control first does. */
  const renamed = () =>
    draft.renaming
      ? renameTag(tags, draft.renaming.index, draft.renaming.name, choices)
      : { tags, notes: [] }
  const sayChange = (
    notes: readonly TagNote[],
    added: readonly string[] = [],
  ) => {
    if (notes.length > 0) say({ kind: "notes", notes, added })
    else say(added.length > 0 ? { kind: "added", tags: added } : null)
  }

  const add = (text: string) => {
    const kept = renamed()
    const result = addTags(kept.tags, text, choices)
    apply(result.tags, NO_DRAFT)
    sayChange([...kept.notes, ...result.notes], result.added)
  }
  const remove = (tag: string) => {
    const kept = renamed()
    const index = kept.tags.indexOf(tag)
    if (index < 0) return
    apply(
      kept.tags.filter((_, at) => at !== index),
      { ...draft, renaming: null },
    )
    say({ kind: "removed", tag, index, notes: kept.notes })
    focusControl(rowsRef, "remove", index)
  }
  const undoRemove = (tag: string, index: number) => {
    // The tenant's tags, read since, can have made another tag this one (STY-317 S8). In
    // Google Sheets mode an item keeps one tag in two capitalisations (STY-037 D6).
    const has = tags.findIndex((other) =>
      choices.scope === "tenant" ? sameTag(other, tag) : other === tag,
    )
    const at = has < 0 ? Math.min(index, tags.length) : has
    apply(
      has < 0 ? [...tags.slice(0, at), tag, ...tags.slice(at)] : tags,
      draft,
    )
    say({ kind: "putBack", tag })
    focusControl(rowsRef, "remove", at)
  }
  const startRename = (tag: string) => {
    const kept = renamed()
    const index = kept.tags.indexOf(tag)
    if (index < 0) return
    apply(kept.tags, { ...draft, renaming: { index, name: tag } })
    // In place of any Undo, which would put a tag back among tags that have changed since.
    sayChange(kept.notes)
    focusNextRef.current = () => {
      renameFieldRef.current?.focus()
      renameFieldRef.current?.select()
    }
  }
  /** Renames the tag being changed to `name`, or with `null` leaves it as it was. */
  const finishRename = (name: string | null) => {
    if (!draft.renaming) return
    const { index } = draft.renaming
    const result =
      name === null
        ? { tags, notes: [] }
        : renameTag(tags, index, name, choices)
    apply(result.tags, { ...draft, renaming: null })
    sayChange(result.notes)
    focusRow(index)
  }
  /** Takes the tag `name` as `tag`, one of those it may mean (STY-317 D3). */
  const resolve = (name: string, tag: string) => {
    const kept = renamed()
    const index = kept.tags.findIndex((other) => sameTag(other, name))
    const result = renameTag(kept.tags, index, tag, choices)
    apply(result.tags, { ...draft, renaming: null })
    sayChange([...kept.notes, ...result.notes])
    focusRow(index)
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
  const newName = collapseWhiteSpace(asOneName(draft.renaming?.name ?? ""))
  const message = said?.message
  const text = message ? tagsMessageText(message, choices.scope, t) : ""
  const quiet = message?.kind === "added" || message?.kind === "putBack"

  return (
    <div ref={controlsRef} className="contents">
      {tags.length > 0 && (
        <ul
          ref={rowsRef}
          aria-label={t("roadmaps.edit.tags.onItem")}
          className="relative flex flex-col border-b border-border"
        >
          {tags.map((tag, index) => (
            <li
              key={tag}
              className="flex flex-col gap-2 border-t border-border py-2"
            >
              <div className="flex items-center justify-between gap-2">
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
                        apply(tags, {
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
                        apply(tags, {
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
                        finishRename(
                          event.key === "Enter"
                            ? event.currentTarget.value
                            : null,
                        )
                      }}
                    />
                    <div className="flex shrink-0 gap-2">
                      <RowButton
                        icons={icons}
                        Icon={CheckIcon}
                        word={t("roadmaps.edit.tags.update")}
                        subject={tag}
                        onClick={() => {
                          finishRename(draft.renaming?.name ?? null)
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
                          finishRename(null)
                        }}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <Badge
                      lang={written(tag, languageOf(tag, sharing)).lang}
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
              </div>
              <WhichTag
                typed={draft.renaming?.index === index ? newName : tag}
                sharing={sharing}
                onChoose={resolve}
              />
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
              else apply(tags, { ...draft, adding: value })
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
      {/* Until the form is refused, its offers serve. */}
      {refused && (
        <WhichTag
          typed={typed}
          sharing={sharing}
          onChoose={(_, tag) => {
            add(tag)
            focusNextRef.current = () => addField()?.focus()
          }}
        />
      )}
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
    </div>
  )
}

/** The language of a tag's name: English, but for one that is the Welsh name of several. */
const languageOf = (name: string, sharing: TagsDraftState["sharing"]) =>
  sharing(name).length > 0 ? "cy" : "en"

/** `input`'s text with `pasted` where the browser would put it: over the selection, at the caret. */
function withPasted(input: HTMLInputElement, pasted: string): string {
  const { value, selectionStart, selectionEnd } = input
  const start = selectionStart ?? value.length
  return value.slice(0, start) + pasted + value.slice(selectionEnd ?? start)
}
