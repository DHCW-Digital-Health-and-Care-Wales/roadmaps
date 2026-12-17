/**
 * What every roadmap shares, besides its text: where each section goes, and the
 * landing page categories' icons and colours, by key. Their names are the
 * snapshot's; the built-in categories' descriptions and the sections' names are in
 * the catalogues (src/i18n/locales/), under `horizons`, `sections`, `categories`
 * and `otherCategory`.
 */
import {
  Ambulance,
  Database,
  FlaskConical,
  Hospital,
  House,
  LayoutGrid,
  ShieldPlus,
  type LucideIcon,
} from "lucide-react"
import {
  BUILT_IN_CATEGORY_KEYS,
  SECTION_IDS,
  type BuiltInCategoryKey,
  type CategoryRef,
  type Localised,
  type SectionId,
} from "./types"

const SECTION_PLACEMENT: Record<SectionId, "before" | "after"> = {
  "recently-delivered": "before",
  "delivered-this-year": "after",
  "not-doing": "after",
}

export const SECTIONS = SECTION_IDS.map((id) => ({
  id,
  placement: SECTION_PLACEMENT[id],
}))

/** A landing page group of roadmaps. */
export interface Category {
  /** Its snapshot key, or null for "Other roadmaps", which has no category. */
  key: string | null
  /** Its snapshot name, or null for "Other roadmaps", named in the catalogues. */
  name: Localised | null
  /** Icon background, at least 3:1 contrast against white. */
  iconTone:
    | "health"
    | "community"
    | "tests"
    | "urgent"
    | "hospital"
    | "data"
    | "neutral"
  icon: LucideIcon
}

type Look = Pick<Category, "iconTone" | "icon">

const CATEGORY_LOOKS: Record<BuiltInCategoryKey, Look> = {
  "public-health-apps": { iconTone: "health", icon: ShieldPlus },
  "gp-community-services": {
    iconTone: "community",
    icon: House,
  },
  "tests-scans-results": {
    iconTone: "tests",
    icon: FlaskConical,
  },
  "urgent-emergency-care": {
    iconTone: "urgent",
    icon: Ambulance,
  },
  "hospital-specialist-care": {
    iconTone: "hospital",
    icon: Hospital,
  },
  "national-systems-data": { iconTone: "data", icon: Database },
}

/** The look of "Other roadmaps" and of any category not built in. */
const NEUTRAL_LOOK: Look = {
  iconTone: "neutral",
  icon: LayoutGrid,
}

/** Whether a key is one of DHCW's built-in categories, with its own look and description. */
export const isBuiltInCategoryKey = (
  key: string | null,
): key is BuiltInCategoryKey =>
  (BUILT_IN_CATEGORY_KEYS as readonly (string | null)[]).includes(key)

/** A snapshot category with its look: its own when built in, otherwise the neutral one. */
export const toCategory = ({ key, name }: CategoryRef): Category => ({
  key,
  name,
  ...(isBuiltInCategoryKey(key) ? CATEGORY_LOOKS[key] : NEUTRAL_LOOK),
})

/** The last landing page group, for roadmaps with no Category. */
export const OTHER_CATEGORY: Category = {
  key: null,
  name: null,
  ...NEUTRAL_LOOK,
}
