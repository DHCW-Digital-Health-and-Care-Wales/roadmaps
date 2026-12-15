<script lang="ts">
  import { Check, Pencil, Plus, Trash, X } from "@lucide/svelte"
  import type { TFunction } from "i18next"
  import type { Attachment } from "svelte/attachments"

  import { Badge } from "@/components/ui/badge"
  import { Button } from "@/components/ui/button"
  import { Input } from "@/components/ui/input"
  import { Label } from "@/components/ui/label"
  import { useTranslation } from "@/i18n"
  import { cn } from "@/lib/utils"

  import WrittenText from "../components/written-text.svelte"
  import { useWritten } from "../hooks/use-content.svelte.ts"
  import {
    addTags,
    asOneName,
    endsATag,
    NO_DRAFT,
    offeredTags,
    renameTag,
    type TagInUse,
    type TagNote,
    type TagsDraft,
  } from "./item-tags"
  import TagRowButton from "./tag-row-button.svelte"
  import TagRowProbe from "./tag-row-probe.svelte"
  import { useRowIcons } from "./use-row-icons.svelte.ts"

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
    inUse: readonly TagInUse[]
    /** Attaches to "Add a tag", which takes focus as the field opens. */
    focusOnOpen: Attachment<HTMLElement>
    onApply: (tags: readonly string[], draft: TagsDraft) => void
  }

  /** `input`'s text with `pasted` where the browser would put it: over the selection, at the caret. */
  function withPasted(input: HTMLInputElement, pasted: string): string {
    const { value, selectionStart, selectionEnd } = input
    const start = selectionStart ?? value.length
    return value.slice(0, start) + pasted + value.slice(selectionEnd ?? start)
  }

  /** What the field says of tags not kept as typed. */
  function notesText(notes: readonly TagNote[], t: TFunction): string {
    return notes
      .map(({ kind, typed, tag }) =>
        t(`roadmaps.edit.tags.notes.${kind}`, { typed, tag }),
      )
      .join(" ")
  }

  /** What the status line says for `message`. */
  function messageText(message: Message, t: TFunction): string {
    switch (message.kind) {
      case "notes":
        return [
          ...(message.added.length > 0
            ? [
                t("roadmaps.edit.tags.added", {
                  tags: message.added.join(", "),
                }),
              ]
            : []),
          notesText(message.notes, t),
        ].join(" ")
      case "added":
        return t("roadmaps.edit.tags.added", { tags: message.tags.join(", ") })
      case "removed":
        return t("roadmaps.edit.tags.removed", { tag: message.tag })
      case "putBack":
        return t("roadmaps.edit.tags.putBack", { tag: message.tag })
    }
  }

  /**
   * The open Tags field's controls. Every control first keeps a name still being changed
   * (S15); each addition, removal and refusal is said in a status line (S11); focus stays
   * in the field, on the control that takes the place of the one used.
   */
  const { tags, draft, inUse, focusOnOpen, onApply }: TagsEditorProps = $props()

  const translation = useTranslation()
  const written = useWritten()
  const id = $props.id()
  const addId = `${id}-add`
  const elsewhereId = `${id}-elsewhere`

  // Numbered, so a message said twice running is still a new one.
  let said = $state.raw<{ serial: number; message: Message } | null>(null)
  const say = (message: Message | null) => {
    said = message ? { serial: (said?.serial ?? 0) + 1, message } : null
  }

  let rowsEl = $state.raw<HTMLUListElement | null>(null)
  let offersEl = $state.raw<HTMLUListElement | null>(null)
  let renameFieldEl = $state.raw<HTMLInputElement | null>(null)
  let addFieldEl: HTMLInputElement | null = null
  const icons = useRowIcons(() => tags)

  // Focus is moved once the change that asked for it has been drawn.
  let pendingFocus = $state.raw<(() => void) | null>(null)
  $effect(() => {
    const run = pendingFocus
    if (!run) return
    pendingFocus = null
    run()
  })

  const focusControl = (
    getList: () => HTMLUListElement | null,
    control: "rename" | "remove" | "offer",
    index: number,
  ) => {
    pendingFocus = () => {
      const controls = getList()?.querySelectorAll<HTMLElement>(
        `[data-tag-control="${control}"]`,
      )
      const at = Math.min(index, (controls?.length ?? 0) - 1)
      ;(controls?.[at] ?? addFieldEl)?.focus()
    }
  }

  /** The tags with a name still being changed kept, as every control first does. */
  const renamed = () =>
    draft.renaming
      ? renameTag(tags, draft.renaming.index, draft.renaming.name, inUse).tags
      : tags

  const sayChange = (
    notes: readonly TagNote[],
    added: readonly string[] = [],
  ) => {
    if (notes.length > 0) say({ kind: "notes", notes, added })
    else say(added.length > 0 ? { kind: "added", tags: added } : null)
  }

  const add = (text: string) => {
    const result = addTags(renamed(), text, inUse)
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
    focusControl(() => rowsEl, "remove", index)
  }
  const undoRemove = (tag: string, index: number) => {
    const at = Math.min(index, tags.length)
    onApply([...tags.slice(0, at), tag, ...tags.slice(at)], draft)
    say({ kind: "putBack", tag })
    focusControl(() => rowsEl, "remove", at)
  }
  const startRename = (tag: string) => {
    const kept = renamed()
    const index = kept.indexOf(tag)
    if (index < 0) return
    onApply(kept, { ...draft, renaming: { index, name: tag } })
    // An Undo would put a tag back among tags that have changed since.
    say(null)
    pendingFocus = () => {
      renameFieldEl?.focus()
      renameFieldEl?.select()
    }
  }
  const finishRename = (keep: boolean) => {
    if (!draft.renaming) return
    const { index, name } = draft.renaming
    const result = keep
      ? renameTag(tags, index, name, inUse)
      : { tags, notes: [] }
    onApply(result.tags, { ...draft, renaming: null })
    sayChange(result.notes)
    focusControl(() => rowsEl, "rename", index)
  }

  const typed = $derived(draft.adding.replace(/\s+/g, " ").trim())
  const offered = $derived(offeredTags(inUse, tags, draft.adding))
  const anyOffered = $derived(offeredTags(inUse, tags, "").length > 0)
  const message = $derived(said?.message)
  const text = $derived(message ? messageText(message, translation.t) : "")
  const quiet = $derived(
    message?.kind === "added" || message?.kind === "putBack",
  )
</script>

{#if tags.length > 0}
  <ul
    bind:this={rowsEl}
    {@attach icons.attach}
    aria-label={translation.t("roadmaps.edit.tags.onItem")}
    class="relative flex flex-col border-b border-border"
  >
    {#each tags as tag, index (tag)}
      <li
        class="flex items-center justify-between gap-2 border-t border-border py-2"
      >
        {#if draft.renaming?.index === index}
          <Input
            bind:ref={renameFieldEl}
            aria-label={translation.t("roadmaps.edit.tags.renameField", {
              tag,
            })}
            value={draft.renaming.name}
            autocomplete="off"
            autocapitalize="off"
            class="flex-1"
            oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
              onApply(tags, {
                ...draft,
                renaming: { index, name: event.currentTarget.value },
              })
            }}
            onpaste={(
              event: ClipboardEvent & { currentTarget: HTMLInputElement },
            ) => {
              // A one-line field drops a pasted line break, joining the words
              // it parted: here it reads as a space, as a comma does (S7).
              const pasted = event.clipboardData?.getData("text") ?? ""
              if (!endsATag(pasted)) return
              event.preventDefault()
              onApply(tags, {
                ...draft,
                renaming: {
                  index,
                  name: withPasted(event.currentTarget, asOneName(pasted)),
                },
              })
            }}
            onkeydown={(
              event: KeyboardEvent & { currentTarget: HTMLInputElement },
            ) => {
              if (event.key !== "Enter" && event.key !== "Escape") return
              // Neither confirms the form nor closes its dialog (S15).
              event.preventDefault()
              event.stopPropagation()
              finishRename(event.key === "Enter")
            }}
          />
          <div class="flex shrink-0 gap-2">
            <TagRowButton
              icons={icons.current}
              Icon={Check}
              word={translation.t("roadmaps.edit.tags.update")}
              subject={tag}
              onclick={() => {
                finishRename(true)
              }}
            />
            <TagRowButton
              icons={icons.current}
              Icon={X}
              word={translation.t("roadmaps.edit.tags.cancelRename")}
              subject={translation.t("roadmaps.edit.tags.cancelRenameSubject", {
                tag,
              })}
              onclick={() => {
                finishRename(false)
              }}
            />
          </div>
        {:else}
          <Badge
            lang={written(tag, "en").lang}
            class="min-w-0 shrink justify-start text-left"
          >
            {tag}
          </Badge>
          <div class="flex shrink-0 gap-2">
            <TagRowButton
              icons={icons.current}
              Icon={Pencil}
              word={translation.t("roadmaps.edit.tags.rename")}
              subject={tag}
              data-tag-control="rename"
              onclick={() => {
                startRename(tag)
              }}
            />
            <TagRowButton
              icons={icons.current}
              Icon={Trash}
              word={translation.t("roadmaps.edit.tags.remove")}
              subject={tag}
              data-tag-control="remove"
              onclick={() => {
                remove(tag)
              }}
            />
          </div>
        {/if}
      </li>
    {/each}
    <TagRowProbe
      {tags}
      words={[
        translation.t("roadmaps.edit.tags.rename"),
        translation.t("roadmaps.edit.tags.remove"),
      ]}
    />
  </ul>
{/if}
<div class="flex flex-col gap-1.5">
  <Label for={addId} class="text-body-xs">
    {translation.t("roadmaps.edit.tags.add")}
  </Label>
  <div class="flex gap-2">
    <Input
      bind:ref={
        () => addFieldEl,
        (el: HTMLInputElement | null) => {
          addFieldEl = el
        }
      }
      {@attach focusOnOpen}
      id={addId}
      value={draft.adding}
      autocomplete="off"
      autocapitalize="off"
      oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
        const { value } = event.currentTarget
        // A comma ends a tag, however it was typed (S7).
        if (endsATag(value)) add(value)
        else onApply(tags, { ...draft, adding: value })
      }}
      onpaste={(
        event: ClipboardEvent & { currentTarget: HTMLInputElement },
      ) => {
        // A one-line field drops a pasted line break, which ends a tag too.
        const pasted = event.clipboardData?.getData("text") ?? ""
        if (!endsATag(pasted)) return
        event.preventDefault()
        add(withPasted(event.currentTarget, pasted))
      }}
      onkeydown={(
        event: KeyboardEvent & { currentTarget: HTMLInputElement },
      ) => {
        // With nothing typed, Enter confirms the form, as in its other fields.
        if (event.key !== "Enter" || typed === "") return
        event.preventDefault()
        add(draft.adding)
      }}
    />
    <Button
      type="button"
      variant="secondary"
      onclick={() => {
        if (typed !== "") add(draft.adding)
        addFieldEl?.focus()
      }}
    >
      {translation.t("roadmaps.edit.tags.addButton")}
      <span class="sr-only">
        {translation.t("roadmaps.edit.tags.addButtonSubject")}
      </span>
    </Button>
  </div>
</div>
<div
  class={cn(
    "flex flex-wrap items-center gap-x-3 gap-y-1.5 text-body-xs",
    (text === "" || quiet) && "sr-only",
  )}
>
  <p role="status">
    {#key said?.serial}
      <span>{text}</span>
    {/key}
  </p>
  {#if message?.kind === "removed"}
    {@const removedTag = message.tag}
    {@const removedIndex = message.index}
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onclick={() => {
        undoRemove(removedTag, removedIndex)
      }}
    >
      {translation.t("roadmaps.edit.tags.undoRemove")}
      <span class="sr-only">
        {translation.t("roadmaps.edit.tags.undoRemoveSubject", {
          tag: removedTag,
        })}
      </span>
    </Button>
  {/if}
</div>
{#if anyOffered}
  <div class="flex flex-col gap-1.5">
    <p id={elsewhereId} class="text-body-xs font-bold">
      {translation.t("roadmaps.edit.tags.elsewhere")}
    </p>
    {#if offered.length > 0}
      <ul
        bind:this={offersEl}
        aria-labelledby={elsewhereId}
        class="flex flex-wrap gap-2"
      >
        {#each offered as { tag, count }, index (tag)}
          <li class="flex max-w-full">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label={translation.t("roadmaps.edit.tags.offer", {
                tag,
                count,
              })}
              data-tag-control="offer"
              class="h-auto min-h-8 max-w-full py-1 text-left wrap-anywhere whitespace-normal"
              onclick={() => {
                add(tag)
                focusControl(() => offersEl, "offer", index)
              }}
            >
              <Plus data-icon="inline-start" aria-hidden="true" />
              <WrittenText written="en" text={tag} />
            </Button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="text-body-xs text-muted-foreground">
        {translation.t("roadmaps.edit.tags.noMatch", { typed })}
      </p>
    {/if}
  </div>
{/if}
