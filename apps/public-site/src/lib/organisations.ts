/**
 * The organisations in the filter: those the snapshot's roadmaps name, each with its
 * `org` id in filter URLs and its group in the dropdown. NHS Wales's organisations
 * keep their built-in group and order; any other goes under all of Wales when it is
 * national, or under other NHS Wales bodies. Group names are in the catalogues
 * (`organisationGroups` in src/i18n/locales/).
 */
// The snapshot schema imports this under Node, so it names the files it imports.
import { compareText, fold } from "./text.ts"
import {
  ORGANISATION_GROUP_IDS,
  type Organisation,
  type OrganisationGroupId,
  type OrganisationRef,
  type Roadmap,
} from "./types.ts"

/**
 * The `org` value in filter URLs: the code folded to lower-case letters and digits,
 * so "P&I" is 'pi'.
 */
export const organisationId = (code: string) =>
  fold(code).replace(/[^a-z0-9]/g, "")

// NHS Wales's organisations by id, in display order.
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

const toOrganisation = (ref: OrganisationRef): Organisation => {
  const id = organisationId(ref.code)
  return {
    ...ref,
    id,
    group:
      BUILT_IN_GROUPS.get(id) ??
      (ref.national ? "all-wales" : "other-nhs-wales-bodies"),
  }
}

// Built-in organisations first, in their order, then the rest by code.
const builtInRank = (id: string) => {
  const rank = BUILT_IN_ORDER.indexOf(id)
  return rank === -1 ? BUILT_IN_ORDER.length : rank
}

const compareOrganisations = (a: Organisation, b: Organisation) =>
  ORGANISATION_GROUP_IDS.indexOf(a.group) -
    ORGANISATION_GROUP_IDS.indexOf(b.group) ||
  builtInRank(a.id) - builtInRank(b.id) ||
  compareText(a.code, b.code)

/**
 * Every organisation the roadmaps name, once each by id (the first roadmap to name
 * one gives its names), in display order.
 */
export function organisationDirectory(roadmaps: Roadmap[]): Organisation[] {
  const byId = new Map<string, Organisation>()
  for (const ref of roadmaps.flatMap((roadmap) => roadmap.organisations)) {
    const organisation = toOrganisation(ref)
    if (!byId.has(organisation.id)) byId.set(organisation.id, organisation)
  }
  return [...byId.values()].sort(compareOrganisations)
}
