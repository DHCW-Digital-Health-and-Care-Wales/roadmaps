import type { Roadmap } from "@/domain/roadmap/roadmap"

/** A member, as a lead or as one who may become one, by their name as stored. */
export interface Lead {
  readonly personId: string
  readonly displayName: string
}

/**
 * One active assignment of a lead to a roadmap (ADR-019). The roadmap is named by where
 * the data source keeps it (`Roadmap.itemsLocation`, the API's id for it), as its id is
 * unique only within its tenant: compared, never shown.
 */
interface Assignment extends Lead {
  readonly roadmapLocation: string
}

/** A tenant's assignments, and who may be assigned (STY-177). */
export interface RoadmapAssignments {
  /** By roadmap, then each roadmap's leads by name: the API's order. */
  readonly assignments: readonly Assignment[]
  /**
   * Every member who may be assigned, those already assigned included, by name; `null`
   * to a member who may neither manage assignments nor edit roadmaps.
   */
  readonly assignableMembers: readonly Lead[] | null
}

/** Why a refusal calls for the person's own role and membership to be checked. */
export type AccessRefusal = "forbidden" | "not-found"

/**
 * An assignment or unassignment nothing confirmed: it may have landed. `replayRefused`
 * says the write, sent again as its answer was lost, was refused for permission or found
 * nothing, which leaves the first send unsettled (CHO-143 S1).
 */
export interface UnconfirmedAssignment {
  readonly status: "unconfirmed"
  readonly replayRefused?: AccessRefusal | undefined
}

/**
 * What assigning a lead came to (STY-168 D6): done, refused as the member may not lead
 * roadmaps, refused as the roadmap or the member (or the person's own membership) is
 * gone, or none confirmed.
 */
export type AssignOutcome =
  | { readonly status: "assigned" | "not-eligible" | "not-found" }
  | UnconfirmedAssignment

/**
 * What unassigning a lead came to (STY-168 D6): done, the assignment already ended
 * included (STY-167 D9), refused as the roadmap (or the person's own membership) is
 * gone, or none confirmed.
 */
export type UnassignOutcome =
  { readonly status: "unassigned" | "not-found" } | UnconfirmedAssignment

/** The leads assigned to `roadmap`, in the answer's order. */
export function leadsForRoadmap(
  data: RoadmapAssignments,
  roadmap: Pick<Roadmap, "itemsLocation">,
): Lead[] {
  return data.assignments
    .filter(({ roadmapLocation }) => roadmapLocation === roadmap.itemsLocation)
    .map(({ personId, displayName }) => ({ personId, displayName }))
}

/** Whom a roadmap's leads are shown to, as their session says. */
export interface LeadsReader {
  readonly personId: string | null
  /** They may edit every roadmap (`roadmaps:edit-any`), assigned or not. */
  readonly editsAny: boolean
}

/** A roadmap's leads as the reader is shown them, and whether the two reads disagree. */
export interface ReconciledLeads {
  readonly leads: readonly Lead[]
  readonly disagrees: boolean
}

/**
 * A roadmap's `leads` as read, set beside its `canEdit` (STY-170 D22). The two are
 * separate reads, so they can disagree about the reader in either direction: a roadmap
 * they may edit whose leads leave them out, or one they may only read whose leads name
 * them. A reader who may edit every roadmap edits it named or not, so never disagrees.
 * Whatever the reads say, the reader is never shown as a lead of a roadmap they may not
 * change.
 */
export function reconcileLeads(
  leads: readonly Lead[],
  canEdit: boolean,
  reader: LeadsReader,
): ReconciledLeads {
  const named = leads.some(({ personId }) => personId === reader.personId)
  return {
    leads:
      canEdit || !named
        ? leads
        : leads.filter(({ personId }) => personId !== reader.personId),
    disagrees: !reader.editsAny && canEdit !== named,
  }
}

/**
 * Where each roadmap `personId` leads is kept, as the API lists their assignments,
 * roadmaps the tab hasn't listed included.
 */
export function locationsForPerson(
  data: RoadmapAssignments,
  personId: string,
): ReadonlySet<string> {
  return new Set(
    data.assignments
      .filter((assignment) => assignment.personId === personId)
      .map(({ roadmapLocation }) => roadmapLocation),
  )
}

/** The roadmaps of `roadmaps` that `personId` leads, in their order. */
export function roadmapsForPerson(
  data: RoadmapAssignments,
  roadmaps: readonly Roadmap[],
  personId: string,
): Roadmap[] {
  const led = locationsForPerson(data, personId)
  return roadmaps.filter(({ itemsLocation }) => led.has(itemsLocation))
}

/**
 * `data` once `lead` was assigned to each of `assigned` and unassigned from each of
 * `unassigned`, as the API confirmed (STY-169 D7), so what a failed read leaves held
 * matches what the API now holds. An assignment it adds comes last, out of the API's
 * order, until the next read.
 */
export function withLeadWrites(
  data: RoadmapAssignments,
  lead: Lead,
  assigned: readonly Pick<Roadmap, "itemsLocation">[],
  unassigned: readonly Pick<Roadmap, "itemsLocation">[],
): RoadmapAssignments {
  const ended = new Set(unassigned.map(({ itemsLocation }) => itemsLocation))
  const kept = data.assignments.filter(
    (assignment) =>
      assignment.personId !== lead.personId ||
      !ended.has(assignment.roadmapLocation),
  )
  const held = locationsForPerson({ ...data, assignments: kept }, lead.personId)
  const added = assigned
    .filter(({ itemsLocation }) => !held.has(itemsLocation))
    .map(({ itemsLocation }) => ({
      roadmapLocation: itemsLocation,
      personId: lead.personId,
      displayName: lead.displayName,
    }))
  return { ...data, assignments: [...kept, ...added] }
}
