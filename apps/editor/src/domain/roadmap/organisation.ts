import {
  resolve,
  type ContentLanguage,
  type LocalisedText,
  type ResolvedText,
} from "./localised-text"

/**
 * An NHS Wales body a roadmap item's work can be for, or All Wales for national work,
 * served by the repository's organisation list (ADR-014; shared with the public site,
 * ADR-011).
 */
export interface Organisation {
  /** Unique in the list, and never changes: items name their organisations by it. */
  id: string
  /** What it is known by in short, `CAVUHB`; `null` for one with none, as All Wales. */
  abbreviation: LocalisedText | null
  /** The name a card shows: `Cardiff and Vale`. */
  shortName: LocalisedText
  /** The full name: `Cardiff and Vale University Health Board`. */
  name: LocalisedText
  /** True for All Wales, and any other an admin marks so; screens show these first. */
  national: boolean
  /**
   * When it was retired, as an ISO 8601 date and time, or `null` while it can be chosen.
   * An item that already has a retired one keeps it. Always `null` in Google Sheets.
   */
  retiredAt: string | null
}

/**
 * What names an organisation where a person chooses one, in `language`: its short name,
 * with its abbreviation in brackets unless it has none or that says the same again, as
 * "HEIW" does (STY-272 S4). Either may be the English, for want of a Welsh one.
 */
export function organisationLabel(
  { shortName, abbreviation }: Pick<Organisation, "shortName" | "abbreviation">,
  language: ContentLanguage,
): { shortName: ResolvedText; abbreviation: ResolvedText | null } {
  const name = resolve(shortName, language)
  const short = abbreviation && resolve(abbreviation, language)
  return {
    shortName: name,
    abbreviation: short && short.text !== name.text ? short : null,
  }
}
