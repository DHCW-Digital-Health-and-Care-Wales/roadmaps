import {
  CheckIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import type { RefObject } from "react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

import { WrittenText } from "../components/content-text"
import { useWritten } from "../hooks/use-content"
import { asOneName, endsATag, type TagInUse, type TagsDraft } from "./item-tags"
import { RowButton, RowProbe } from "./tag-row-buttons"
import { type SaidTags, tagsMessageText } from "./tags-messages"

interface TagRowsListProps {
  tags: readonly string[]
  renaming: TagsDraft["renaming"]
  icons: boolean
  rowsRef: RefObject<HTMLUListElement | null>
  renameFieldRef: RefObject<HTMLInputElement | null>
  onRenameChange: (index: number, name: string) => void
  onFinishRename: (keep: boolean) => void
  onStartRename: (tag: string) => void
  onRemove: (tag: string) => void
}

/** The item's current tags as rows with Rename/Remove controls and inline renaming. */
export function TagRowsList({
  tags,
  renaming,
  icons,
  rowsRef,
  renameFieldRef,
  onRenameChange,
  onFinishRename,
  onStartRename,
  onRemove,
}: TagRowsListProps) {
  const { t } = useTranslation()
  if (tags.length === 0) return null

  return (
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
          {renaming?.index === index ? (
            <TagRenameRow
              tag={tag}
              index={index}
              name={renaming.name}
              icons={icons}
              renameFieldRef={renameFieldRef}
              onRenameChange={onRenameChange}
              onFinishRename={onFinishRename}
            />
          ) : (
            <TagDisplayRow
              tag={tag}
              icons={icons}
              onStartRename={onStartRename}
              onRemove={onRemove}
            />
          )}
        </li>
      ))}
      <RowProbe
        tags={tags}
        words={[t("roadmaps.edit.tags.rename"), t("roadmaps.edit.tags.remove")]}
      />
    </ul>
  )
}

function TagRenameRow({
  tag,
  index,
  name,
  icons,
  renameFieldRef,
  onRenameChange,
  onFinishRename,
}: {
  tag: string
  index: number
  name: string
  icons: boolean
  renameFieldRef: RefObject<HTMLInputElement | null>
  onRenameChange: (index: number, name: string) => void
  onFinishRename: (keep: boolean) => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <Input
        ref={renameFieldRef}
        aria-label={t("roadmaps.edit.tags.renameField", { tag })}
        value={name}
        autoComplete="off"
        autoCapitalize="off"
        className="flex-1"
        onChange={(event) => {
          onRenameChange(index, event.target.value)
        }}
        onPaste={(event) => {
          // A one-line field drops a pasted line break, joining the words
          // it parted: here it reads as a space, as a comma does (S7).
          const pasted = event.clipboardData.getData("text")
          if (!endsATag(pasted)) return
          event.preventDefault()
          onRenameChange(
            index,
            withPasted(event.currentTarget, asOneName(pasted)),
          )
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return
          // Neither confirms the form nor closes its dialog (S15).
          event.preventDefault()
          event.stopPropagation()
          onFinishRename(event.key === "Enter")
        }}
      />
      <div className="flex shrink-0 gap-2">
        <RowButton
          icons={icons}
          Icon={CheckIcon}
          word={t("roadmaps.edit.tags.update")}
          subject={tag}
          onClick={() => {
            onFinishRename(true)
          }}
        />
        <RowButton
          icons={icons}
          Icon={XIcon}
          word={t("roadmaps.edit.tags.cancelRename")}
          subject={t("roadmaps.edit.tags.cancelRenameSubject", { tag })}
          onClick={() => {
            onFinishRename(false)
          }}
        />
      </div>
    </>
  )
}

function TagDisplayRow({
  tag,
  icons,
  onStartRename,
  onRemove,
}: {
  tag: string
  icons: boolean
  onStartRename: (tag: string) => void
  onRemove: (tag: string) => void
}) {
  const { t } = useTranslation()
  const written = useWritten()
  return (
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
            onStartRename(tag)
          }}
        />
        <RowButton
          icons={icons}
          Icon={Trash2Icon}
          word={t("roadmaps.edit.tags.remove")}
          subject={tag}
          data-tag-control="remove"
          onClick={() => {
            onRemove(tag)
          }}
        />
      </div>
    </>
  )
}

interface TagAddInputProps {
  addId: string
  adding: string
  typed: string
  focusOnOpen: (control: HTMLElement | null) => void
  onTyping: (value: string) => void
  onAdd: (text: string) => void
  onFocusAdd: () => void
}

/** Input and button for adding one or more tags by typing, comma/Enter or multi-line paste. */
export function TagAddInput({
  addId,
  adding,
  typed,
  focusOnOpen,
  onTyping,
  onAdd,
  onFocusAdd,
}: TagAddInputProps) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={addId} size="sm">
        {t("roadmaps.edit.tags.add")}
      </Label>
      <div className="flex gap-2">
        <Input
          ref={focusOnOpen}
          id={addId}
          value={adding}
          autoComplete="off"
          autoCapitalize="off"
          onChange={(event) => {
            const { value } = event.target
            // A comma ends a tag, however it was typed (S7).
            if (endsATag(value)) onAdd(value)
            else onTyping(value)
          }}
          onPaste={(event) => {
            // A one-line field drops a pasted line break, which ends a tag too.
            const pasted = event.clipboardData.getData("text")
            if (!endsATag(pasted)) return
            event.preventDefault()
            onAdd(withPasted(event.currentTarget, pasted))
          }}
          onKeyDown={(event) => {
            // With nothing typed, Enter confirms the form, as in its other fields.
            if (event.key !== "Enter" || typed === "") return
            event.preventDefault()
            onAdd(adding)
          }}
        />
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            if (typed !== "") onAdd(adding)
            onFocusAdd()
          }}
        >
          {t("roadmaps.edit.tags.addButton")}{" "}
          <span className="sr-only">
            {t("roadmaps.edit.tags.addButtonSubject")}
          </span>
        </Button>
      </div>
    </div>
  )
}

interface TagsStatusLineProps {
  said: SaidTags | null
  onUndoRemove: (tag: string, index: number) => void
}

/** Live status line and optional Undo button after removing a tag (S11). */
export function TagsStatusLine({ said, onUndoRemove }: TagsStatusLineProps) {
  const { t } = useTranslation()
  const message = said?.message
  const text = message ? tagsMessageText(message, t) : ""
  const quiet = message?.kind === "added" || message?.kind === "putBack"

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1.5 text-body-xs",
        (text === "" || quiet) && "sr-only",
      )}
    >
      <p role="status">
        {/* A new node each time, so a message said twice is announced twice. */}
        <span key={said?.serial}>{text}</span>
      </p>
      {message?.kind === "removed" && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            onUndoRemove(message.tag, message.index)
          }}
        >
          {t("roadmaps.edit.tags.undoRemove")}{" "}
          <span className="sr-only">
            {t("roadmaps.edit.tags.undoRemoveSubject", { tag: message.tag })}
          </span>
        </Button>
      )}
    </div>
  )
}

interface TagSuggestionsListProps {
  elsewhereId: string
  offered: readonly TagInUse[]
  typed: string
  offersRef: RefObject<HTMLUListElement | null>
  onOfferClick: (tag: string, index: number) => void
}

/** Buttons offering tags carried by the roadmap's other items, narrowed by what is typed (S3, S18). */
export function TagSuggestionsList({
  elsewhereId,
  offered,
  typed,
  offersRef,
  onOfferClick,
}: TagSuggestionsListProps) {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col gap-1.5">
      <p id={elsewhereId} className="text-body-xs font-bold">
        {t("roadmaps.edit.tags.elsewhere")}
      </p>
      {offered.length > 0 ? (
        <ul
          ref={offersRef}
          aria-labelledby={elsewhereId}
          className="flex flex-wrap gap-2"
        >
          {offered.map(({ tag, count }, index) => (
            <li key={tag} className="flex max-w-full">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                wrap
                aria-label={t("roadmaps.edit.tags.offer", { tag, count })}
                data-tag-control="offer"
                className="max-w-full text-left wrap-anywhere"
                onClick={() => {
                  onOfferClick(tag, index)
                }}
              >
                <PlusIcon data-icon="inline-start" aria-hidden="true" />
                <WrittenText written="en" text={tag} />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body-xs text-muted-foreground">
          {t("roadmaps.edit.tags.noMatch", { typed })}
        </p>
      )}
    </div>
  )
}

/** `input`'s text with `pasted` where the browser would put it: over the selection, at the caret. */
function withPasted(
  input: Pick<HTMLInputElement, "value" | "selectionStart" | "selectionEnd">,
  pasted: string,
): string {
  const { value, selectionStart, selectionEnd } = input
  const start = selectionStart ?? value.length
  return value.slice(0, start) + pasted + value.slice(selectionEnd ?? start)
}
