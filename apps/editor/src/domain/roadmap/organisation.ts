import type { LocalisedText } from "./localised-text"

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
  /** True for All Wales only, which screens show before the others. */
  national: boolean
}
