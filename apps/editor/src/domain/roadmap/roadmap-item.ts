import type { DetailLine } from "./item-details"
import type { LocalisedText } from "./localised-text"
import type { RoadmapPlacement } from "./roadmap-placement"

/**
 * An item's details in each language, each its own outline (ADR-015, _STY-135 to STY-138
 * amendments_): the Welsh is never paired line by line with the English, and may differ
 * from it in length and nesting. Each is `[]` when there is none; there is no Welsh
 * without English. A Welsh interface shows the Welsh outline whole, or with none the
 * English one whole, as it does every other text.
 */
export interface LocalisedDetails {
  en: DetailLine[]
  cy: DetailLine[]
}

/**
 * A tag on an item: its English name, any Welsh, and its identity in the data source,
 * as an item's own `id` is (STY-155 S1). The API's tags are its tenant's list, each known
 * by its UUID, which a save names it by; a spreadsheet's are text alone, `null`, as is a
 * tag typed on an item and not yet published.
 */
export type RoadmapTag = LocalisedText & { readonly id: string | null }

/**
 * One piece of work on a roadmap (ADR-011). Optional text is `null` when it has no
 * English; text keeps its line breaks. A roadmap's items are in the order its data source
 * holds them (ADR-012).
 */
export interface RoadmapItem {
  /**
   * Its identity within its roadmap, never shown; `null` until the data source gives it
   * one (a row with no ID yet, or a repeat of an earlier row's).
   */
  id: string | null
  /** Its English is never empty. */
  title: LocalisedText
  /** `null` for an unplaced item: no recognised horizon, so the public site skips it. */
  placement: RoadmapPlacement | null
  /** For an unplaced item, its horizon as written (`""` when blank); otherwise `null`. */
  writtenHorizon: string | null
  description: LocalisedText | null
  expectedOutcome: LocalisedText | null
  phase: LocalisedText | null
  /** In the order written, no English repeated. */
  tags: RoadmapTag[]
  /**
   * Whether the data source holds any Welsh for its tags, shown in `tags` or not: Welsh
   * that can't be paired with the English is left out of them. While it does, the tags
   * are not edited (STY-037 D14, D16).
   */
  hasWelshTags: boolean
  /**
   * The ids of the organisations the work is for (ADR-014), no repeats, in no promised
   * order: a screen sorts them. Only ids the organisation list holds.
   */
  organisationIds: string[]
  /**
   * The organisation codes the data source names that the list doesn't hold, as written,
   * in the order written, no repeats: they are not shown, and the public site drops
   * them too.
   */
  unknownOrganisationCodes: string[]
  details: LocalisedDetails
  /**
   * Whether the data source holds any Welsh for its details, in `details.cy` or not, as
   * `hasWelshTags` says of its tags. While it does, the details are not edited (STY-039
   * D8, D11), since a spreadsheet pairs the Welsh with the English line by line. Its data
   * source sets it, never `details.cy`'s length: one that keeps the outlines apart says
   * `false` (STY-151 S1).
   */
  hasWelshDetails: boolean
  /**
   * The Welsh details the data source holds that `details.cy` leaves out, as written: a
   * spreadsheet's Welsh that borrows any line's English, or can't be paired with it, so
   * the item shows its English outline whole. Otherwise `null`, as from a data source
   * that keeps the outlines apart. It is compared with what a later read holds, so a
   * co-lead's change to it is still found (ADR-012 STY-070 amendments, STY-151 S1).
   */
  writtenWelshDetails: string | null
}
