/**
 * The organisations in the filter: those the snapshot's roadmaps name, each with its
 * group in the dropdown. NHS Wales's organisations keep their built-in group and order;
 * any other goes under all of Wales when it is national, or under other NHS Wales
 * bodies. Group names are in the catalogues (`organisationGroups` in
 * src/i18n/locales/).
 */
import { compareText } from "./text"
import {
  ORGANISATION_GROUP_IDS,
  type Organisation,
  type OrganisationGroupId,
  type OrganisationRef,
  type Roadmap,
} from "./types"

// NHS Wales's organisations by key, in display order.
const BUILT_IN_GROUPS = new Map<string, OrganisationGroupId>([
  ["national", "all-wales"],
  ["abuhb", "health-boards"],
  ["bcuhb", "health-boards"],
  ["cavuhb", "health-boards"],
  ["ctmuhb", "health-boards"],
  ["hduhb", "health-boards"],
  ["pthb", "health-boards"],
  ["sbuhb", "health-boards"],
  ["vunhst", "nhs-trusts"],
  ["wast", "nhs-trusts"],
  ["phw", "nhs-trusts"],
  ["heiw", "special-health-authorities"],
  ["dhcw", "special-health-authorities"],
  ["pi", "other-nhs-wales-bodies"],
])

const BUILT_IN_ORDER = [...BUILT_IN_GROUPS.keys()]

const toOrganisation = (ref: OrganisationRef): Organisation => ({
  ...ref,
  group:
    BUILT_IN_GROUPS.get(ref.key) ??
    (ref.national ? "all-wales" : "other-nhs-wales-bodies"),
})

// Built-in organisations first, in their order, then the rest by English name.
const builtInRank = (key: string) => {
  const rank = BUILT_IN_ORDER.indexOf(key)
  return rank === -1 ? BUILT_IN_ORDER.length : rank
}

const compareOrganisations = (a: Organisation, b: Organisation) =>
  ORGANISATION_GROUP_IDS.indexOf(a.group) -
    ORGANISATION_GROUP_IDS.indexOf(b.group) ||
  builtInRank(a.key) - builtInRank(b.key) ||
  compareText(a.name.en, b.name.en)

/**
 * Every organisation the roadmaps name, once each by key (they all name it alike), in
 * display order.
 */
export function organisationDirectory(roadmaps: Roadmap[]): Organisation[] {
  const byKey = new Map(
    roadmaps
      .flatMap((roadmap) => roadmap.organisations)
      .map((ref) => [ref.key, toOrganisation(ref)]),
  )
  return [...byKey.values()].sort(compareOrganisations)
}
