/**
 * Roadmap content model: the snapshot in .data/roadmaps.json that
 * scripts/sync-roadmaps.ts writes at build time, shaped like the public read API's
 * roadmaps (ADR-017, _STY-157 amendments_) whatever its source: the Google Sheet
 * (scripts/parse-roadmap.ts) by default, or the public read API with
 * `ROADMAPS_SOURCE=api` (scripts/api-roadmaps.ts). Text shared by every roadmap is in the
 * catalogues (src/i18n/locales/). Display text is language-keyed, and empty Welsh
 * falls back to English (src/i18n/localised.ts).
 */

// The single source of truth for where a card can appear. The sheet parser,
// the snapshot schema and the page content are all built from these lists.
export const HORIZON_IDS = ["now", "next", "later"] as const

/** The fixed sections shown around the horizons (see `sections` in src/i18n/locales/). */
export const SECTION_IDS = [
  "recently-delivered",
  "delivered-this-year",
  "not-doing",
] as const

export const PLACEMENT_IDS = [...HORIZON_IDS, ...SECTION_IDS] as const

export type Horizon = (typeof HORIZON_IDS)[number]

export type SectionId = (typeof SECTION_IDS)[number]

/** Where a card appears: one of the horizons or one of the sections. */
export type Placement = (typeof PLACEMENT_IDS)[number]

/**
 * DHCW's built-in category keys, in their display order, which DHCW's tenant is
 * seeded with (apps/api/tools/seed/lists.py). A snapshot's categories carry their
 * own key, name and position, so a category with another key is shown too; these
 * keys only pick the built-in icons, colours and descriptions (src/lib/content.ts,
 * `categories` in src/i18n/locales/).
 */
export const BUILT_IN_CATEGORY_KEYS = [
  "public-health-apps",
  "gp-community-services",
  "tests-scans-results",
  "urgent-emergency-care",
  "hospital-specialist-care",
  "national-systems-data",
] as const

export type BuiltInCategoryKey = (typeof BUILT_IN_CATEGORY_KEYS)[number]

/** Groups of organisations in the filter's dropdown, in display order. */
export const ORGANISATION_GROUP_IDS = [
  "all-wales",
  "health-boards",
  "nhs-trusts",
  "special-health-authorities",
  "other-nhs-wales-bodies",
] as const

export type OrganisationGroupId = (typeof ORGANISATION_GROUP_IDS)[number]

export interface Localised {
  cy: string
  en: string
}

/** One line of an outline: `level` > 0 nests it under the previous shallower line. */
export interface OutlineLine {
  text: string
  level: number
}

/**
 * An item's details: an outline per language, independent of each other (ADR-015,
 * _STY-135 to STY-138 amendments_). Empty Welsh shows the English outline whole.
 */
export interface Outlines {
  en: OutlineLine[]
  cy: OutlineLine[]
}

/** A landing page category, as the snapshot names it. */
export interface CategoryRef {
  /** Stable and URL-safe; one key names one category across the snapshot. */
  key: string
  name: Localised
  /** Display order, lowest first. */
  position: number
}

/** An organisation that a roadmap's items can be for. */
export interface OrganisationRef {
  /**
   * Stable and URL-safe, such as "cavuhb" or "pi": its `org` value in filter URLs.
   * One key names one organisation across the snapshot.
   */
  key: string
  /** Shown beside its name, such as "CAVUHB" or "HEIW" ("AaGIC"), when it has one. */
  abbreviation?: Localised | undefined
  shortName: Localised
  name: Localised
  /** Work for every organisation in Wales. */
  national: boolean
}

/**
 * An organisation in the filter: an `OrganisationRef` with its group in the dropdown
 * (src/lib/organisations.ts).
 */
export interface Organisation extends OrganisationRef {
  group: OrganisationGroupId
}

/**
 * The organisation filter: work for `org`, and, unless `includeNational` is
 * false, work for all of Wales. `org` null shows everything.
 */
export interface OrgFilter {
  org: Organisation | null
  includeNational: boolean
}

export const NO_ORG_FILTER: OrgFilter = { org: null, includeNational: true }

/** An optional field is absent from the snapshot, or undefined as the parser makes it. */
export interface RoadmapItem {
  title: Localised
  description: Localised
  outcome?: Localised | undefined
  phase?: Localised | undefined
  tags?: Localised[] | undefined
  details?: Outlines | undefined
  /** Keys of who the work is for, each one of its roadmap's `organisations`. */
  organisations?: string[] | undefined
}

export interface RoadmapMeta {
  title: Localised
  /** Landing page group; null puts the roadmap under "Other roadmaps". */
  category: CategoryRef | null
  /**
   * Optional programme or family name, shown above the landing page card title
   * and as "Family: Title" in the roadmap page's heading and title.
   */
  family: Localised
  statusLabel: Localised
  lastUpdated: string
  /**
   * Hex highlight colour for this roadmap: its family's, or `DEFAULT_COLOUR` when
   * it has none.
   */
  colour: string
  vision: Localised
  serviceDescription: Localised
  /**
   * Name shown as "Product lead" under the roadmap page's title; '' hides it.
   * A person's name, so it is the same in both languages.
   */
  productLead: string
}

export interface Roadmap {
  slug: string
  /**
   * The source's name for the roadmap: its sheet's tab, or its slug when read from the
   * API. The sync's log prints it and `roadmap.json` publishes it.
   */
  sheetName: string
  meta: RoadmapMeta
  /** The organisations its items are for, in any order (the directory sorts them). */
  organisations: OrganisationRef[]
  items: Record<Placement, RoadmapItem[]>
}

/** A roadmap's highlight colour when it has none of its own. */
export const DEFAULT_COLOUR = "#325083"
