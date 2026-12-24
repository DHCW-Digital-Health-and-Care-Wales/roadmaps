import { collapseWhiteSpace, isVisibleText, nameKey } from "@/lib/text"

import { isHexColour } from "./colour"
import type { Family } from "./family"
import { createItemId, createUnusedId } from "./item-id"
import type { LocalisedText } from "./localised-text"
import type { Roadmap } from "./roadmap"

/** What a Product Lead types to add or change a family (ADR-013): English only. */
export interface FamilyInput {
  name: string
  /** `#rrggbb`. */
  colour: string
}

export type FamilyField = keyof FamilyInput

/** Why a family's name or colour can't be saved (STY-029 S6). */
export interface FamilyInputProblems {
  /**
   * Blank, holding a character that cannot be seen (CHO-080), or another family's name,
   * folded as names match.
   */
  name?: "blank" | "invisible-character" | "taken"
  /** Not `#rrggbb`. */
  colour?: "invalid"
}

/** A family's change, as confirmed: the family as read, its changed fields, its roadmaps. */
export interface FamilyEdit {
  /** The family as the page read it: each field's base value. */
  family: Family
  /** The fields changed, each as `checkFamilyInput` gives it. */
  changes: Partial<FamilyInput>
  /** The ids of the roadmaps the confirmation named (STY-029 S8). */
  members: readonly string[]
}

/**
 * A field someone else changed since the page read it: its current value differs from both
 * its base and its pending value, as ADR-012 finds a roadmap's conflicts. The API compares
 * a name as one pair (STY-243 D9), so there `current`, its English, may equal either when
 * its Welsh alone changed.
 */
export type FamilyConflict = {
  base: string
  pending: string
  current: string
} & (
  | {
      field: "name"
      /** The Welsh name now beside the English one `current` holds; `""` for none. */
      currentCy: string
    }
  | { field: "colour" }
)

/** A field's value as the data source holds it now, a name in both its languages. */
export type HeldFamilyField =
  | { field: "name"; current: LocalisedText }
  | { field: "colour"; current: string }

/**
 * What adding or changing a family came to. Every outcome but `saved` and `unconfirmed`
 * wrote nothing; an addition is only `saved`, `name-taken`, `limit-reached` or `unconfirmed`.
 */
export type FamilyOutcome =
  /** The family, as written, and every roadmap in it. */
  | { status: "saved"; family: Family }
  /** Another family now has the name, folded. */
  | { status: "name-taken" }
  /** The tenant is at its limit of families (CHO-082): of an addition through the API alone. */
  | { status: "limit-reached" }
  /** A co-lead changed a field being changed. */
  | { status: "refused"; conflicts: FamilyConflict[] }
  /** A roadmap joined or left the family since the confirmation: these are its roadmaps now. */
  | { status: "members-changed"; members: Roadmap[] }
  /** The family is no longer listed. */
  | { status: "family-not-found" }
  /** The answer was lost and a re-read failed: the family may have been saved (DEF-015). */
  | { status: "unconfirmed" }

interface Settled {
  kind: "settled"
  outcome: FamilyOutcome
}

/**
 * The input trimmed, each run of white space in its name one space as the API keeps a
 * list's name (CHO-077), its colour lower case, and what is wrong with it among
 * `families`. `own` is the family being changed, as read, which may keep its own name,
 * even one the rule for a new name would refuse (CHO-080 D5).
 */
export function checkFamilyInput(
  { name, colour }: FamilyInput,
  families: readonly Family[],
  own?: Family,
): { input: FamilyInput; problems: FamilyInputProblems } {
  const input = {
    name: collapseWhiteSpace(name),
    colour: colour.trim().toLowerCase(),
  }
  const problems: FamilyInputProblems = {}
  if (input.name === "") problems.name = "blank"
  else if (
    !isVisibleText(input.name) &&
    (!own || renamed(own, name, input.name))
  ) {
    problems.name = "invisible-character"
  } else if (nameTaken(input.name, families, own?.id)) problems.name = "taken"
  if (!isHexColour(input.colour)) problems.colour = "invalid"
  return { input, problems }
}

/**
 * Whether `typed`, collapsed as `checked`, renames `base`. A name typed as `base` holds
 * it, outer spaces aside, does not, though checking collapses its inner white space: a
 * name stored before names were collapsed stays as it is until it is renamed (CHO-077).
 */
function renamed(base: Family, typed: string, checked: string): boolean {
  return typed.trim() !== base.name.en.trim() && checked !== base.name.en
}

/**
 * The fields of `typed`, as `checkFamilyInput` gave them (`checked`), that change `base`.
 */
export function changedFamilyFields(
  base: Family,
  typed: FamilyInput,
  checked: FamilyInput,
): Partial<FamilyInput> {
  return {
    ...(renamed(base, typed.name, checked.name) ? { name: checked.name } : {}),
    ...(checked.colour === base.colour ? {} : { colour: checked.colour }),
  }
}

/** The roadmaps in the family, in the order given. */
export function familyMembers(
  roadmaps: readonly Roadmap[],
  familyId: string,
): Roadmap[] {
  return roadmaps.filter((roadmap) => roadmap.familyId === familyId)
}

/**
 * A new family from checked input, with an ID in the `Item ID` format that no row of the
 * list holds (`takenIds`), and no Welsh name; refused when the list, as read now, has
 * the name.
 */
export function planNewFamily(
  input: FamilyInput,
  families: readonly Family[],
  takenIds: ReadonlySet<string> = new Set(),
  newId: () => string = createItemId,
): Settled | { kind: "write"; family: Family } {
  if (nameTaken(input.name, families)) {
    return { kind: "settled", outcome: { status: "name-taken" } }
  }
  const id = createUnusedId(
    new Set([...takenIds, ...families.map(({ id }) => id)]),
    newId,
  )
  return {
    kind: "write",
    family: { id, name: { en: input.name, cy: "" }, colour: input.colour },
  }
}

/**
 * The family as it will be written, and its roadmaps, from the lists as read now
 * (ADR-013): a field not changed keeps its current value, and the Welsh name is never
 * changed. Settled, writing nothing, when the family is gone, a field changed is in
 * conflict, its roadmaps are not those confirmed, or another family has the new name.
 */
export function planFamilyChange(
  edit: FamilyEdit,
  current: { families: readonly Family[]; roadmaps: readonly Roadmap[] },
): Settled | { kind: "write"; family: Family; members: Roadmap[] } {
  const { family: base, changes, members } = edit
  const family = current.families.find(({ id }) => id === base.id)
  if (family === undefined) {
    return { kind: "settled", outcome: { status: "family-not-found" } }
  }

  const conflicts = familyFieldChanges(edit, family).filter(inConflict)
  if (conflicts.length > 0) {
    return { kind: "settled", outcome: { status: "refused", conflicts } }
  }

  const found = familyMembers(current.roadmaps, family.id)
  const confirmed = new Set(members)
  if (
    found.length !== confirmed.size ||
    found.some(({ id }) => !confirmed.has(id))
  ) {
    return {
      kind: "settled",
      outcome: { status: "members-changed", members: found },
    }
  }

  if (
    changes.name !== undefined &&
    nameTaken(changes.name, current.families, family.id)
  ) {
    return { kind: "settled", outcome: { status: "name-taken" } }
  }

  return {
    kind: "write",
    family: {
      id: family.id,
      name: { en: changes.name ?? family.name.en, cy: family.name.cy },
      colour: changes.colour ?? family.colour,
    },
    members: found,
  }
}

/**
 * Whether `families` lists the family with its name and colour: how a write whose answer
 * was lost is settled (ADR-012 Option 16).
 */
export function familyHeld(
  family: Family,
  families: readonly Family[] | null,
): boolean {
  const found = families?.find(({ id }) => id === family.id)
  return found?.name.en === family.name.en && found.colour === family.colour
}

/**
 * What a family addition whose answer was lost came to, from the families read again
 * (STY-134 D4): its `id` listed is the family saved; else another family with its name,
 * as the API folds names, means the name was taken. `null` when neither is listed, so
 * the write may not have been made.
 */
export function settleLostNewFamily(
  id: string,
  name: string,
  families: readonly Family[],
): FamilyOutcome | null {
  const written = families.find((family) => family.id === id)
  if (written) return { status: "saved", family: written }
  return apiNameTaken(name, families, id) ? { status: "name-taken" } : null
}

/**
 * What a family change whose answer was lost came to, from the families read again
 * (STY-134 D4): gone is `family-not-found`; each changed field listed as pending is the
 * change saved; a field listed as neither its base nor pending is a conflict, as is a name
 * whose Welsh is not its base's, since the API changes a name as one pair (STY-243 D9);
 * another family with the new name, as the API folds names, means the name was taken.
 * `null` when the fields are still listed as their base, so the write may not have been
 * made.
 */
export function settleLostFamilyChange(
  edit: FamilyEdit,
  families: readonly Family[],
): FamilyOutcome | null {
  const family = families.find(({ id }) => id === edit.family.id)
  if (family === undefined) return { status: "family-not-found" }

  const changed = familyFieldChanges(edit, family)
  const conflicts = changed.filter(
    (field) =>
      inConflict(field) ||
      (field.field === "name" && field.currentCy !== edit.family.name.cy),
  )
  if (conflicts.length > 0) return { status: "refused", conflicts }
  if (changed.every(({ current, pending }) => current === pending)) {
    return { status: "saved", family }
  }
  return edit.changes.name !== undefined &&
    apiNameTaken(edit.changes.name, families, family.id)
    ? { status: "name-taken" }
    : null
}

/**
 * The field `held` of `edit`, the value it holds now beside its base and pending values;
 * `null` when the edit does not change it.
 */
export function fieldChange(
  { family, changes }: FamilyEdit,
  held: HeldFamilyField,
): FamilyConflict | null {
  if (held.field === "name") {
    return changes.name === undefined
      ? null
      : {
          field: "name",
          base: family.name.en,
          pending: changes.name,
          current: held.current.en,
          currentCy: held.current.cy,
        }
  }
  return changes.colour === undefined
    ? null
    : {
        field: "colour",
        base: family.colour,
        pending: changes.colour,
        current: held.current,
      }
}

/**
 * The base a field in conflict is decided against, once seen: `family` with that field as
 * the data source holds it now, a name's Welsh too, or the API would refuse it again.
 */
export function rebasedOn(family: Family, conflict: FamilyConflict): Family {
  return conflict.field === "name"
    ? { ...family, name: { en: conflict.current, cy: conflict.currentCy } }
    : { ...family, colour: conflict.current }
}

/** Each field `edit` changes, with the value `family` holds for it now. */
function familyFieldChanges(
  edit: FamilyEdit,
  family: Family,
): FamilyConflict[] {
  const held: HeldFamilyField[] = [
    { field: "name", current: family.name },
    { field: "colour", current: family.colour },
  ]
  return held.flatMap((field) => fieldChange(edit, field) ?? [])
}

/** Whether someone else changed a field since its base, to another value than this. */
function inConflict({ base, pending, current }: FamilyConflict): boolean {
  return current !== base && current !== pending
}

function nameTaken(
  name: string,
  families: readonly Family[],
  ownId?: string,
): boolean {
  const key = nameKey(name)
  return families.some(
    ({ id, name: { en } }) => id !== ownId && nameKey(en) === key,
  )
}

/**
 * Whether another family has `name` as the API tells family names apart: trimmed and in
 * any letter case (`lower(btrim(name_en))`), not as `nameKey` folds them (STY-134 D4).
 */
function apiNameTaken(
  name: string,
  families: readonly Family[],
  ownId: string,
): boolean {
  const key = name.trim().toLowerCase()
  return families.some(
    ({ id, name: { en } }) => id !== ownId && en.trim().toLowerCase() === key,
  )
}
