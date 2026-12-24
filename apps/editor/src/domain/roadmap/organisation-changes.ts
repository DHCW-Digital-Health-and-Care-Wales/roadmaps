import { activeEntries } from "./active-entries"
import {
  checkListName,
  englishNameTaken,
  LIST_NAME_MAX_LENGTH,
  nameOver,
  sameName,
  takenProblem,
  type ListNameProblems,
} from "./list-entry-name"
import {
  collapseText,
  CONTENT_LANGUAGES,
  localise,
  type ContentLanguage,
  type LocalisedText,
} from "./localised-text"
import type { Organisation } from "./organisation"

/** Each text a form asks for, and the field that holds it in each language. */
export const ORGANISATION_FIELDS = {
  name: { en: "nameEn", cy: "nameCy" },
  shortName: { en: "shortNameEn", cy: "shortNameCy" },
  abbreviation: { en: "abbreviationEn", cy: "abbreviationCy" },
} as const

export type OrganisationText = keyof typeof ORGANISATION_FIELDS

/** The texts, in the order a form asks for them. */
const ORGANISATION_TEXTS = [
  "name",
  "shortName",
  "abbreviation",
] as const satisfies readonly OrganisationText[]

export type OrganisationField =
  (typeof ORGANISATION_FIELDS)[OrganisationText][ContentLanguage]

/** The most code points each text may hold in either language, as the API bounds it. */
export const ORGANISATION_MAX_LENGTH: Readonly<
  Record<OrganisationText, number>
> = {
  name: LIST_NAME_MAX_LENGTH,
  shortName: 100,
  abbreviation: 32,
}

/** An organisation as a form holds it: an abbreviation blank in English is none. */
export type OrganisationInput = Record<OrganisationText, LocalisedText> &
  Pick<Organisation, "national">

/** Why a field can't be saved; `needs-english` is a Welsh abbreviation alone. */
type OrganisationProblem = NonNullable<ListNameProblems["en"]> | "needs-english"

export type OrganisationInputProblems = Partial<
  Record<OrganisationField, OrganisationProblem>
>

/** An organisation's change, as confirmed: the organisation as read, and what it becomes. */
export interface OrganisationEdit {
  /** The organisation as the page read it: what it holds is the change's base. */
  organisation: Organisation
  /** All it is to hold, as `checkOrganisationInput` gives it. */
  input: OrganisationInput
}

/**
 * A text of an organisation's changed by someone else since the page read it, in either
 * language: the API compares the two as one pair (STY-243 D9). `pending` is what keeping
 * this change comes to, and either is blank for no abbreviation.
 */
export interface OrganisationConflict {
  field: OrganisationText
  pending: LocalisedText
  current: LocalisedText
}

/**
 * What an organisation's write can come to either way. Only `saved` and, perhaps,
 * `unconfirmed` wrote anything.
 */
type OrganisationWriteOutcome =
  /** The organisation, as the data source now holds it. */
  | { status: "saved"; organisation: Organisation }
  /** Another has the English full name, perhaps a retired one. */
  | { status: "name-taken" }
  /** Another shows the same abbreviation in `language`, perhaps a retired one. */
  | { status: "abbreviation-taken"; language: ContentLanguage }
  /** Its answer was lost and nothing settled it: it may have been saved. */
  | { status: "unconfirmed" }

/** What adding an organisation came to. */
export type NewOrganisationOutcome =
  | OrganisationWriteOutcome
  /** The tenant is at its limit of organisations (CHO-082), so nothing was written. */
  | { status: "limit-reached" }

/** What changing an organisation came to. */
export type OrganisationChangeOutcome =
  | OrganisationWriteOutcome
  /** Someone else changed texts this changes, so nothing was written. */
  | { status: "refused"; conflicts: readonly OrganisationConflict[] }
  /** The organisation is no longer listed, so nothing was written. */
  | { status: "organisation-not-found" }

/**
 * An organisation as it would be saved, its texts as `checkListName` keeps them, and what
 * is wrong with each among `organisations`. A first check over those last read, retired
 * ones too, as they keep their names; the API has the last word. `own` is the organisation
 * being changed, as read: what is left as it was is not checked.
 */
export function checkOrganisationInput(
  typed: OrganisationInput,
  organisations: readonly Organisation[],
  own?: Organisation,
): { input: OrganisationInput; problems: OrganisationInputProblems } {
  const stored = own && organisationInputOf(own)
  const name = checkListName(typed.name, stored?.name, (en) =>
    englishNameTaken(en, organisations, own?.id),
  )
  const shortName = checkListName(
    typed.shortName,
    stored?.shortName,
    () => null,
    ORGANISATION_MAX_LENGTH.shortName,
  )
  const abbreviation = checkAbbreviation(
    typed.abbreviation,
    organisations.filter(({ id }) => id !== own?.id),
    stored?.abbreviation,
  )
  return {
    input: {
      name: name.name,
      shortName: shortName.name,
      abbreviation: abbreviation.text,
      national: typed.national,
    },
    problems: {
      ...byField("name", name.problems),
      ...byField("shortName", shortName.problems),
      ...abbreviation.problems,
    },
  }
}

function byField(
  text: OrganisationText,
  { en, cy }: ListNameProblems,
): OrganisationInputProblems {
  return {
    ...(en && { [ORGANISATION_FIELDS[text].en]: en }),
    ...(cy && { [ORGANISATION_FIELDS[text].cy]: cy }),
  }
}

/**
 * An abbreviation may be left out, but not given in Welsh alone (DEF-065 D3). One shown as
 * `stored` was in a language is not compared in it: clearing the Welsh, or changing the
 * English a blank Welsh one shows, changes what Welsh screens show.
 */
function checkAbbreviation(
  typed: LocalisedText,
  others: readonly Organisation[],
  stored: LocalisedText | undefined,
): { text: LocalisedText; problems: OrganisationInputProblems } {
  const { name: text, problems: found } = checkListName(
    typed,
    stored,
    () => null,
    ORGANISATION_MAX_LENGTH.abbreviation,
  )
  if (text.en === "" && text.cy === "") return { text, problems: {} }
  const problems = byField("abbreviation", found)
  if (text.en === "") problems.abbreviationEn = "needs-english"
  const compared = CONTENT_LANGUAGES.filter(
    (language) =>
      !stored || localise(stored, language) !== localise(text, language),
  )
  // A blank Welsh one is put right in the English, whichever language it is taken in.
  const fieldOf = (language: ContentLanguage) =>
    abbreviationField(language, text)
  for (const field of new Set(compared.map(fieldOf))) {
    const holders = compared
      .filter((language) => fieldOf(language) === field)
      .flatMap((language) => abbreviationHolders(text, language, others))
    const taken = takenProblem(holders)
    if (taken) problems[field] ??= taken
  }
  return { text, problems }
}

/**
 * The organisations listed that show the same abbreviation in `language`, a blank Welsh one
 * showing the English, as the API tells them apart: by case alone, so "P&I" may stand
 * beside "PI". `text` is the abbreviation as it would be saved.
 */
export function abbreviationHolders(
  text: LocalisedText,
  language: ContentLanguage,
  organisations: readonly Organisation[],
): Organisation[] {
  return organisations.filter(
    ({ abbreviation }) => abbreviation && showsAs(text, language, abbreviation),
  )
}

/** The field to put right for an abbreviation in use in `language`: the one it shows. */
export function abbreviationField(
  language: ContentLanguage,
  { cy }: LocalisedText,
): OrganisationField {
  return ORGANISATION_FIELDS.abbreviation[cy === "" ? "en" : language]
}

/**
 * Whether another active organisation shows the same short name in either language, which
 * is allowed but makes the two look alike on an item's card (STY-246 D13). `ownId` is the
 * organisation being changed; without it, one with the same English full name is the one
 * being added, listed once it is saved.
 */
export function shortNameListed(
  { name, shortName }: Pick<OrganisationInput, "name" | "shortName">,
  organisations: readonly Organisation[],
  ownId?: string,
): boolean {
  const others = activeEntries(organisations).filter((listed) =>
    ownId === undefined
      ? !sharedIn(collapseText(name), [listed.name]).includes("en")
      : listed.id !== ownId,
  )
  return (
    sharedIn(
      collapseText(shortName),
      others.map(({ shortName }) => collapseText(shortName)),
    ).length > 0
  )
}

/** The languages in which one of `others` shows as `text` does. */
function sharedIn(
  text: LocalisedText,
  others: readonly LocalisedText[],
): ContentLanguage[] {
  return CONTENT_LANGUAGES.filter((language) =>
    others.some((other) => showsAs(text, language, other)),
  )
}

/**
 * Whether `other` shows as `text` does in `language`, whatever its case. Inner white space
 * counts, as the API compares it, so give `text` as it would be saved.
 */
function showsAs(
  text: LocalisedText,
  language: ContentLanguage,
  other: LocalisedText,
): boolean {
  const shown = localise(text, language).trim().toLowerCase()
  return (
    shown !== "" && localise(other, language).trim().toLowerCase() === shown
  )
}

/** An abbreviation as an organisation holds it: blank in English, it has none. */
export function abbreviationOf(abbreviation: LocalisedText) {
  return abbreviation.en === "" ? null : abbreviation
}

/** The organisation `input`, once checked, adds under `id`, not retired. */
export function organisationOf(
  id: string,
  { name, shortName, abbreviation, national }: OrganisationInput,
): Organisation {
  return {
    id,
    abbreviation: abbreviationOf(abbreviation),
    shortName,
    name,
    national,
    retiredAt: null,
  }
}

/** What `organisation` holds, as a form does: no abbreviation is a blank one. */
export function organisationInputOf({
  name,
  shortName,
  abbreviation,
  national,
}: Organisation): OrganisationInput {
  return {
    name,
    shortName,
    abbreviation: abbreviation ?? { en: "", cy: "" },
    national,
  }
}

/** The texts `edit` changes, in either language, in the order a form asks for them. */
export function changedTexts({
  organisation,
  input,
}: OrganisationEdit): OrganisationText[] {
  const base = organisationInputOf(organisation)
  return ORGANISATION_TEXTS.filter((text) => !sameName(base[text], input[text]))
}

/** Whether `edit` changes anything the organisation holds. */
export function changesOrganisation(edit: OrganisationEdit): boolean {
  return (
    changedTexts(edit).length > 0 ||
    edit.organisation.national !== edit.input.national
  )
}

/**
 * The conflict `edit` meets in a text that is now `current`. Keeping the change keeps only
 * the languages it changes, but the whole of an abbreviation given where there was none,
 * cleared, or changed where theirs was cleared: half of it over theirs could leave a Welsh
 * one alone, or one neither person wrote.
 */
export function organisationConflict(
  { organisation, input }: OrganisationEdit,
  field: OrganisationText,
  current: LocalisedText,
): OrganisationConflict {
  const base = organisationInputOf(organisation)[field]
  const sent = input[field]
  const whole = [base, sent, current].some(({ en }) => en === "")
  return {
    field,
    pending: whole ? sent : nameOver(current, { base, sent }),
    current,
  }
}

/**
 * The base a text in conflict is decided against, once seen: `organisation` with that text
 * as it is held now, or the API would refuse the change again.
 */
export function organisationRebasedOn(
  organisation: Organisation,
  { field, current }: OrganisationConflict,
): Organisation {
  return organisationOf(organisation.id, {
    ...organisationInputOf(organisation),
    [field]: current,
  })
}
