import type { TFunction } from "i18next"

import type { TagNote } from "./item-tags"

/** What the Tags editor says of a change; `added` and `putBack` reach assistive technology only. */
export type TagsMessage =
  | {
      readonly kind: "notes"
      readonly notes: readonly TagNote[]
      /** Tags added by the same change, said first (S11). */
      readonly added: readonly string[]
    }
  | { readonly kind: "added"; readonly tags: readonly string[] }
  | { readonly kind: "removed"; readonly tag: string; readonly index: number }
  | { readonly kind: "putBack"; readonly tag: string }

/** Chooses the status message for an add/rename result, or `null` when nothing happened. */
export function tagsChangeMessage(
  notes: readonly TagNote[],
  added: readonly string[] = [],
): TagsMessage | null {
  if (notes.length > 0) return { kind: "notes", notes, added }
  return added.length > 0 ? { kind: "added", tags: added } : null
}

/** `input`'s text with `pasted` where the browser would put it: over the selection, at the caret. */
export function withPasted(
  input: Pick<HTMLInputElement, "value" | "selectionStart" | "selectionEnd">,
  pasted: string,
): string {
  const { value, selectionStart, selectionEnd } = input
  const start = selectionStart ?? value.length
  return value.slice(0, start) + pasted + value.slice(selectionEnd ?? start)
}

/** What the field says of tags not kept as typed. */
export function tagsNotesText(notes: readonly TagNote[], t: TFunction): string {
  return notes
    .map(({ kind, typed, tag }) =>
      t(`roadmaps.edit.tags.notes.${kind}`, { typed, tag }),
    )
    .join(" ")
}

/** What the status line says for `message`. */
export function tagsMessageText(message: TagsMessage, t: TFunction): string {
  switch (message.kind) {
    case "notes":
      return [
        ...(message.added.length > 0
          ? [t("roadmaps.edit.tags.added", { tags: message.added.join(", ") })]
          : []),
        tagsNotesText(message.notes, t),
      ].join(" ")
    case "added":
      return t("roadmaps.edit.tags.added", { tags: message.tags.join(", ") })
    case "removed":
      return t("roadmaps.edit.tags.removed", { tag: message.tag })
    case "putBack":
      return t("roadmaps.edit.tags.putBack", { tag: message.tag })
  }
}
