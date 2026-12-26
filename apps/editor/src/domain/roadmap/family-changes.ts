import { nameKey } from "@/lib/text"

import { isHexColour } from "./colour"
import type { Family } from "./family"
import { createItemId, createUnusedId } from "./item-id"
import {
  checkListName,
  nameOver,
  sameName,
  type ListNameProblems,
} from "./list-entry-name"
import type { LocalisedText } from "./localised-text"
import type { Roadmap } from "./roadmap"

/** What a person types to add or change a family (ADR-013). */
export interface FamilyInput {
  /** Its Welsh is optional, `""` for none. Google Sheets writes the English alone. */
  name: LocalisedText
  /** `#rrggbb`. */
  colour: string
}

/** Why a family's names or colour can't be saved (STY-029 S6), by the control at fault. */
export interface FamilyInputProblems {
  /** `taken` is another family's name, folded as names match. */
  nameEn?: ListNameProblems<"taken">["en"]
  nameCy?: ListNameProblems["cy"]
  /** `not-chosen` is none at all; `invalid` is one typed that isn't `#rrggbb`. */
  colour?: "not-chosen" | "invalid"
}

/** One control of a family's form. */
export type FamilyFormField = keyof FamilyInputProblems

/** A family's change, as confirmed: the family as read, its changed fields, its roadmaps. */
export interface FamilyEdit {
  /** The family as the page read it: each field's base value. */
  family: Family
  /** The fields changed, each as `checkFamilyInput` gives it. */
  changes: Partial<FamilyInput>
  /**
   * Google Sheets mode's: the ids of the roadmaps confirmed, which must still be the
   * family's as it is written (STY-029 S8). Empty in API mode, which doesn't check them.
   */
  members: readonly string[]
}

/**
 * A field someone else changed since the page read it: its current value differs from both
 * its base and the value sent, as ADR-012 finds a roadmap's conflicts. The API compares a
 * name as one pair (STY-243 D9). A name's `pending` is what keeping this change comes to:
 * the languages this edit changes over the current name, so someone else's change to the
 * other language is never undone.
 */
export type FamilyConflict =
  | {
      field: "name"
      base: LocalisedText
      pending: LocalisedText
      current: LocalisedText
    }
  | { field: "colour"; base: string; pending: string; current: string }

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
  /** Its answer was lost and nothing settled it: the family may have been saved (DEF-015). */
  | { status: "unconfirmed" }

interface Settled {
  kind: "settled"
  outcome: FamilyOutcome
}

/**
 * The input as it would be saved, and what is wrong with it among `families`: names
 * trimmed, each run of white space one space as the API keeps them (CHO-077), the colour
 * lower case. `own` is the family being changed, as read: a name left as it was, in either
 * language, keeps its stored text and is not checked (CHO-080 D5).
 */
export function checkFamilyInput(
  { name, colour }: FamilyInput,
  families: readonly Family[],
  own?: Family,
): { input: FamilyInput; problems: FamilyInputProblems } {
  const checked = checkListName(name, own?.name, (en) =>
    nameTaken(en, families, own?.id) ? "taken" : null,
  )
  const input = { name: checked.name, colour: colour.trim().toLowerCase() }
  const { en, cy } = checked.problems
  const colourProblem = input.colour === "" ? "not-chosen" : "invalid"
  const problems: FamilyInputProblems = {
    ...(en && { nameEn: en }),
    ...(cy && { nameCy: cy }),
    ...(isHexColour(input.colour) ? {} : { colour: colourProblem }),
  }
  return { input, problems }
}

/** The fields of `input`, as `checkFamilyInput` gave it, that change `base`. */
export function changedFamilyFields(
  base: Family,
  { name, colour }: FamilyInput,
): Partial<FamilyInput> {
  return {
    ...(sameName(name, base.name) ? {} : { name }),
    ...(colour === base.colour ? {} : { colour }),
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
 * list holds (`takenIds`), and no Welsh name, which Google Sheets mode never writes
 * (ADR-013); refused when the list, as read now, has the name.
 */
export function planNewFamily(
  input: FamilyInput,
  families: readonly Family[],
  takenIds: ReadonlySet<string> = new Set(),
  newId: () => string = createItemId,
): Settled | { kind: "write"; family: Family } {
  if (nameTaken(input.name.en, families)) {
    return { kind: "settled", outcome: { status: "name-taken" } }
  }
  const id = createUnusedId(
    new Set([...takenIds, ...families.map(({ id }) => id)]),
    newId,
  )
  return {
    kind: "write",
    family: { id, name: { en: input.name.en, cy: "" }, colour: input.colour },
  }
}

/**
 * The family as a spreadsheet will hold it, and its roadmaps, from the lists as read now
 * (ADR-013): a field not changed keeps its current value, and so does the Welsh name,
 * whatever `edit` says of it. Settled, writing nothing, when the family is gone, a field
 * changed is in conflict, its roadmaps are not those confirmed, or another family has the
 * new name.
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
    nameTaken(changes.name.en, current.families, family.id)
  ) {
    return { kind: "settled", outcome: { status: "name-taken" } }
  }

  return {
    kind: "write",
    family: {
      id: family.id,
      name: { en: changes.name?.en ?? family.name.en, cy: family.name.cy },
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
 * The field `held` of `edit`, the value it holds now beside its base and pending values;
 * `null` when the edit does not change it.
 */
export function fieldChange(
  { family, changes }: FamilyEdit,
  held: HeldFamilyField,
): FamilyConflict | null {
  if (held.field === "name") {
    if (changes.name === undefined) return null
    const { name: base } = family
    const { name: sent } = changes
    const { current } = held
    return {
      field: "name",
      base,
      pending: nameOver(current, { base, sent }),
      current,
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
 * the data source holds it now, a name in both languages, or the API would refuse it again.
 */
export function rebasedOn(family: Family, conflict: FamilyConflict): Family {
  return conflict.field === "name"
    ? { ...family, name: conflict.current }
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

/**
 * Whether someone else changed a field in the spreadsheet since its base, to another value
 * than this: a name by its English alone, the only one written there (ADR-013).
 */
function inConflict(conflict: FamilyConflict): boolean {
  const { base, pending, current } =
    conflict.field === "name"
      ? {
          base: conflict.base.en,
          pending: conflict.pending.en,
          current: conflict.current.en,
        }
      : conflict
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
