import type { TFunction } from "i18next"

import type { TagChoices, TagNote } from "./item-tags"

/** What the editor says of a change; `added` and `putBack` reach assistive technology only. */
export type TagsMessage =
  | {
      readonly kind: "notes"
      readonly notes: readonly TagNote[]
      /** Tags added by the same change, said first (S11). */
      readonly added: readonly string[]
    }
  | { readonly kind: "added"; readonly tags: readonly string[] }
  | {
      readonly kind: "removed"
      readonly tag: string
      readonly index: number
      /** Of a name still being changed, kept first. */
      readonly notes: readonly TagNote[]
    }
  | { readonly kind: "putBack"; readonly tag: string }

/** The copy for each note where a spelling can only be another item's on the roadmap. */
const ROADMAP_NOTES = {
  repeat: "repeat",
  respelt: "respelt",
  respeltRename: "respeltRename",
  merged: "merged",
  welsh: "welsh",
} as const satisfies Record<TagNote["kind"], string>

/** And where it may be the tenant's, on no other item here (STY-253 D3). */
const TENANT_NOTES = {
  ...ROADMAP_NOTES,
  respelt: "respeltInUse",
  respeltRename: "respeltRenameInUse",
} as const satisfies Record<TagNote["kind"], string>

/** What the field says of each tag not kept as typed. */
export function notesText(
  notes: readonly TagNote[],
  scope: TagChoices["scope"],
  t: TFunction,
): string[] {
  const copy = scope === "tenant" ? TENANT_NOTES : ROADMAP_NOTES
  return notes.map(({ kind, typed, tag }) =>
    t(`roadmaps.edit.tags.notes.${copy[kind]}`, { typed, tag }),
  )
}

/** What the status line says for `message`. */
export function tagsMessageText(
  message: TagsMessage,
  scope: TagChoices["scope"],
  t: TFunction,
): string {
  switch (message.kind) {
    case "notes":
      return [
        ...(message.added.length > 0
          ? [t("roadmaps.edit.tags.added", { tags: message.added.join(", ") })]
          : []),
        ...notesText(message.notes, scope, t),
      ].join(" ")
    case "added":
      return t("roadmaps.edit.tags.added", { tags: message.tags.join(", ") })
    case "removed":
      return [
        ...notesText(message.notes, scope, t),
        t("roadmaps.edit.tags.removed", { tag: message.tag }),
      ].join(" ")
    case "putBack":
      return t("roadmaps.edit.tags.putBack", { tag: message.tag })
  }
}
