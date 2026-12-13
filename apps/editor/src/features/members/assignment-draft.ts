import type { Permission } from "@/domain/auth/api-session"
import {
  leadsForRoadmap,
  type Lead,
  type RoadmapAssignments,
} from "@/domain/assignments/roadmap-assignments"
import type { MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { titleOrder } from "@/features/roadmaps/title-order"

/**
 * What the Admin chose in `Manage member`'s checklist (STY-169 D7), by where each roadmap
 * is kept (`Roadmap.itemsLocation`, as the assignments name it): `true` to assign, `false`
 * to unassign. Only a choice that differs from the baseline it was made over is kept, so
 * a read in between changes what the checklist shows only where the Admin chose nothing.
 */
export type AssignmentToggles = ReadonlyMap<string, boolean>

/** Where each roadmap `personId` leads is kept, as the assignments last said. */
export function assignedLocations(
  data: RoadmapAssignments | undefined,
  personId: string,
): ReadonlySet<string> {
  return new Set(
    data?.assignments
      .filter((assignment) => assignment.personId === personId)
      .map(({ roadmapLocation }) => roadmapLocation),
  )
}

/** Whether `roadmap` shows ticked: as chosen, else as the baseline has it. */
export function isSelected(
  baseline: ReadonlySet<string>,
  toggles: AssignmentToggles,
  { itemsLocation }: Pick<Roadmap, "itemsLocation">,
): boolean {
  return toggles.get(itemsLocation) ?? baseline.has(itemsLocation)
}

/** `toggles` once the Admin ticks (`checked`) or unticks `roadmap`. */
export function toggleRoadmap(
  toggles: AssignmentToggles,
  baseline: ReadonlySet<string>,
  { itemsLocation }: Pick<Roadmap, "itemsLocation">,
  checked: boolean,
): AssignmentToggles {
  const next = new Map(toggles)
  if (checked === baseline.has(itemsLocation)) next.delete(itemsLocation)
  else next.set(itemsLocation, checked)
  return next
}

/**
 * The listed roadmaps to assign and to unassign, each in title order: those whose choice
 * still differs from the baseline, so a retry after the baseline caught up sends only
 * what is left (D7).
 */
export function assignmentChanges(
  baseline: ReadonlySet<string>,
  toggles: AssignmentToggles,
  roadmaps: readonly Roadmap[],
  language: ContentLanguage,
): { readonly assign: Roadmap[]; readonly unassign: Roadmap[] } {
  const changed = (wanted: boolean) =>
    roadmaps
      .filter(
        ({ itemsLocation }) =>
          toggles.get(itemsLocation) === wanted &&
          baseline.has(itemsLocation) !== wanted,
      )
      .sort(titleOrder(language))
  return { assign: changed(true), unassign: changed(false) }
}

/** How many of the listed roadmaps show ticked, whether a filter hides them or not. */
export function selectedCount(
  baseline: ReadonlySet<string>,
  toggles: AssignmentToggles,
  roadmaps: readonly Roadmap[],
): number {
  return roadmaps.filter((roadmap) => isSelected(baseline, toggles, roadmap))
    .length
}

/**
 * How many active assignments `personId` holds, as the API lists them, roadmaps the tab
 * hasn't listed included (D3).
 */
export function activeAssignmentCount(
  data: RoadmapAssignments,
  personId: string,
): number {
  return data.assignments.filter(
    (assignment) => assignment.personId === personId,
  ).length
}

/** Of `unassigned`, the roadmaps no lead but `personId` leads (D6). */
export function leftWithoutLeads(
  data: RoadmapAssignments,
  unassigned: readonly Roadmap[],
  personId: string,
): Roadmap[] {
  return unassigned.filter((roadmap) =>
    leadsForRoadmap(data, roadmap).every((each) => each.personId === personId),
  )
}

/**
 * What `Manage member` offers for the roadmaps a member leads with a role (D10): the
 * checklist; a note that an Admin edits every roadmap, or that a Viewer or another role
 * leads none; or, for the signed-in person moving to a role that edits roadmaps but may
 * not assign them, a note that another admin assigns theirs.
 */
export type RoadmapAccess =
  "checklist" | "admin" | "viewer" | "none" | "selfDemotion"

/**
 * What `member` would have with `role`, the role chosen; with no role read, what their own
 * role gives them, from who the API says may be assigned (D10).
 */
export function roadmapAccess({
  role,
  member,
  assignable,
  self,
}: {
  role: MemberRole | undefined
  member: Member
  assignable: readonly Lead[]
  self: boolean
}): RoadmapAccess {
  if (role === undefined) {
    if (assignable.some(({ personId }) => personId === member.personId))
      return "checklist"
    return keyedAccess(member.role.systemKey)
  }
  const holds = (permission: Permission) =>
    role.permissions.includes(permission)
  if (holds("roadmaps:edit"))
    return self && !holds("assignments:manage") ? "selfDemotion" : "checklist"
  if (holds("roadmaps:edit-any")) return "admin"
  return keyedAccess(role.systemKey)
}

function keyedAccess(systemKey: Member["role"]["systemKey"]): RoadmapAccess {
  if (systemKey === "admin") return "admin"
  if (systemKey === "viewer") return "viewer"
  return "none"
}
