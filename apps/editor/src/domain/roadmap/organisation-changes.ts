import {
  checkListName,
  englishNameListed,
  LIST_NAME_MAX_LENGTH,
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

/**
 * What adding an organisation came to. Only `saved` and, perhaps, `unconfirmed` wrote
 * anything.
 */
export type NewOrganisationOutcome =
  /** The organisation, as the data source now holds it. */
  | { status: "saved"; organisation: Organisation }
  /** Another has the English full name, perhaps a retired one, which isn't listed. */
  | { status: "name-taken" }
  /** Another shows the same abbreviation in `language`, perhaps a retired one. */
  | { status: "abbreviation-taken"; language: ContentLanguage }
  /** The tenant is at its limit of organisations (CHO-082). */
  | { status: "limit-reached" }
  /** Its answer was lost and nothing settled it: it may have been saved. */
  | { status: "unconfirmed" }

/**
 * An organisation as it would be saved, its texts as `checkListName` keeps them, and what
 * is wrong with each among `organisations`. A first check over those listed, which a
 * retired one isn't; the API has the last word.
 */
export function checkOrganisationInput(
  typed: OrganisationInput,
  organisations: readonly Organisation[],
): { input: OrganisationInput; problems: OrganisationInputProblems } {
  const name = checkListName(typed.name, undefined, (en) =>
    englishNameListed(en, organisations),
  )
  const shortName = checkListName(
    typed.shortName,
    undefined,
    () => false,
    ORGANISATION_MAX_LENGTH.shortName,
  )
  const abbreviation = checkAbbreviation(typed.abbreviation, organisations)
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

/** An abbreviation may be left out, but not given in Welsh alone (DEF-065 D3). */
function checkAbbreviation(
  typed: LocalisedText,
  organisations: readonly Organisation[],
): { text: LocalisedText; problems: OrganisationInputProblems } {
  const { name: text, problems: found } = checkListName(
    typed,
    undefined,
    () => false,
    ORGANISATION_MAX_LENGTH.abbreviation,
  )
  if (text.en === "" && text.cy === "") return { text, problems: {} }
  const problems = byField("abbreviation", found)
  if (text.en === "") problems.abbreviationEn = "needs-english"
  for (const language of abbreviationListedIn(text, organisations)) {
    problems[abbreviationField(language, text)] ??= "taken"
  }
  return { text, problems }
}

/**
 * The languages in which an organisation listed shows the same abbreviation, a blank
 * Welsh one showing the English, as the API tells them apart: by case alone, so "P&I" may
 * stand beside "PI".
 */
export function abbreviationListedIn(
  abbreviation: LocalisedText,
  organisations: readonly Organisation[],
): ContentLanguage[] {
  return sharedIn(
    abbreviation,
    organisations.flatMap(({ abbreviation }) => abbreviation ?? []),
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
 * Whether another organisation listed shows the same short name in either language, which
 * is allowed but makes the two look alike on an item's card (STY-246 D13). One with the
 * same English full name is this one, listed once it is saved.
 */
export function shortNameListed(
  { name, shortName }: Pick<OrganisationInput, "name" | "shortName">,
  organisations: readonly Organisation[],
): boolean {
  const others = organisations.filter(
    (listed) => !sharedIn(name, [listed.name]).includes("en"),
  )
  return (
    sharedIn(
      shortName,
      others.map(({ shortName }) => shortName),
    ).length > 0
  )
}

/** The languages in which one of `others` shows as `text` does, whatever its case. */
function sharedIn(
  text: LocalisedText,
  others: readonly LocalisedText[],
): ContentLanguage[] {
  const collapsed = collapseText(text)
  return CONTENT_LANGUAGES.filter((language) => {
    const shown = localise(collapsed, language).toLowerCase()
    return (
      shown !== "" &&
      others.some(
        (other) => localise(other, language).trim().toLowerCase() === shown,
      )
    )
  })
}

/** An abbreviation as an organisation holds it: blank in English, it has none. */
export function abbreviationOf(abbreviation: LocalisedText) {
  return abbreviation.en === "" ? null : abbreviation
}

/** The organisation `input`, once checked, adds under `id`. */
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
  }
}
