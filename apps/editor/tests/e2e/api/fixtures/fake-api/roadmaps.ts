import {
  zGetRoadmapScratchResponse,
  zRoadmapAssignmentsResponse,
  zRoadmapItemsResponse,
  zRoadmapsResponse,
  type MeResponse,
  type RoadmapItemResponse,
  type RoadmapResponse,
} from "@roadmaps/api-types"

import { readRefusal } from "./http"
import {
  ALL_WALES,
  BETSI_CADWALADR,
  CARDIFF_AND_VALE,
  DIGITAL_HEALTH,
  PUBLIC_HEALTH,
  PUBLIC_SERVICES,
} from "./lists"
import { CARYS, GARETH, type FakePerson } from "./people"

/** The NHS Wales App's id, which its items are kept under. */
export const NHS_WALES_APP = "c0ffee00-0000-4000-8000-000000000023"

/** The NHS Wales App's published snapshot id in the read-only history stub. */
export const NHS_WALES_APP_PUBLISHED_SNAPSHOT =
  "c0ffee00-0000-4000-8000-000000000091"
/** The NHS Wales App's newer draft snapshot id used when `FakeApi.draftAhead` is active. */
export const NHS_WALES_APP_DRAFT_SNAPSHOT =
  "c0ffee00-0000-4000-8000-000000000092"
/** An earlier historical snapshot id for the NHS Wales App. */
export const NHS_WALES_APP_EARLIER_SNAPSHOT =
  "c0ffee00-0000-4000-8000-000000000090"
/** A snapshot id that `GET …/snapshots/{id}` refuses with `409 roadmap.snapshot_unreadable`. */
export const NHS_WALES_APP_UNREADABLE_SNAPSHOT =
  "c0ffee00-0000-4000-8000-000000000099"

/** The default snapshot id and publication time `listed()` assigns unless overridden. */
const DEFAULT_SNAPSHOT_ID = NHS_WALES_APP_PUBLISHED_SNAPSHOT
export const DEFAULT_PUBLISHED_AT = "2024-12-02T09:00:00Z"

export type ScratchOverride = "present" | "failed"

/** A roadmap as the API lists it, with nothing optional unless `roadmap` gives it. */
function listed(
  roadmap: Pick<RoadmapResponse, "id" | "slug" | "title"> &
    Partial<RoadmapResponse>,
): RoadmapResponse {
  return {
    shortName: roadmap.title.en,
    revision: 1,
    latestSnapshot: { id: DEFAULT_SNAPSHOT_ID, revision: 1 },
    publication: {
      snapshotId: DEFAULT_SNAPSHOT_ID,
      revision: 1,
      publishedAt: DEFAULT_PUBLISHED_AT,
    },
    hasUnpublishedChanges: false,
    family: null,
    category: null,
    statusLabel: null,
    productLead: null,
    lastUpdated: null,
    vision: null,
    serviceDescription: null,
    canEdit: true,
    canPublish: true,
    hasScratch: false,
    ...roadmap,
  }
}

/** An item as the API lists it, with nothing optional unless `fields` gives it. */
function item(
  fields: Pick<RoadmapItemResponse, "id" | "placement" | "position" | "title"> &
    Partial<RoadmapItemResponse>,
): RoadmapItemResponse {
  return {
    description: null,
    expectedOutcome: null,
    phase: null,
    details: null,
    tags: [],
    organisationIds: [],
    ...fields,
  }
}

/**
 * DHCW's roadmaps, like the API's seeded ones (`apps/api/tools/seed/roadmaps.py`): one
 * in a family and one in none, published and not, Welsh beside English and English alone.
 */
export const DHCW_ROADMAPS: readonly RoadmapResponse[] = [
  listed({
    id: "c0ffee00-0000-4000-8000-000000000022",
    slug: "national-data-resource",
    title: { en: "National Data Resource", cy: null },
    publication: null,
  }),
  listed({
    id: NHS_WALES_APP,
    slug: "nhs-wales-app",
    title: { en: "NHS Wales App", cy: "Ap GIG Cymru" },
    family: PUBLIC_SERVICES,
    category: PUBLIC_HEALTH,
    statusLabel: { en: "Live", cy: "Byw" },
    productLead: "Ffion Morgan",
    lastUpdated: "2024-12-02",
    vision: {
      en: "Everyone in Wales can manage their health from their phone.",
      cy: "Gall pawb yng Nghymru reoli eu hiechyd o'u ffôn.",
    },
    serviceDescription: {
      en: "The national app for booking, prescriptions and records.",
      cy: "Yr ap cenedlaethol ar gyfer apwyntiadau, presgripsiynau a chofnodion.",
    },
  }),
]

const ACCESSIBILITY = {
  id: "c0ffee00-0000-4000-8000-000000000041",
  name: { en: "Accessibility", cy: "Hygyrchedd" },
}
const CYBER_SECURITY = {
  id: "c0ffee00-0000-4000-8000-000000000042",
  name: { en: "Cyber security", cy: "Seiberddiogelwch" },
}
const DATA_SHARING = {
  id: "c0ffee00-0000-4000-8000-000000000043",
  name: { en: "Data sharing", cy: "Rhannu data" },
}
const PATIENT_SAFETY = {
  id: "c0ffee00-0000-4000-8000-000000000044",
  name: { en: "Patient safety", cy: "Diogelwch cleifion" },
}

/**
 * The NHS Wales App's items, a shortened subset of the API's seeded ones
 * (`apps/api/tools/seed/roadmaps.py`) over this fake's organisations, in page order:
 * one in each placement, every field a card shows among them, details in Welsh beside
 * English and in English alone, and tags by English name. The full-stack suite reads the
 * seed's own.
 */
export const NHS_WALES_APP_ITEMS: readonly RoadmapItemResponse[] = [
  item({
    id: "c0ffee00-0000-4000-8000-000000000101",
    placement: "recently-delivered",
    position: 1,
    title: {
      en: "Order repeat prescriptions",
      cy: "Archebu presgripsiynau amlroddadwy",
    },
    phase: { en: "Live", cy: "Byw" },
    tags: [ACCESSIBILITY, PATIENT_SAFETY],
    organisationIds: [ALL_WALES],
  }),
  item({
    id: "c0ffee00-0000-4000-8000-000000000102",
    placement: "now",
    position: 1,
    title: {
      en: "Book GP appointments",
      cy: "Trefnu apwyntiadau meddyg teulu",
    },
    description: {
      en: "See and book the appointments your practice offers online.",
      cy: "Gweld a threfnu'r apwyntiadau y mae eich practis yn eu cynnig ar-lein.",
    },
    details: {
      en: "Choose a time that suits you\n- See free appointments at your practice\n-- Morning and evening slots\nReminders before your appointment",
      cy: "Dewiswch amser sy'n addas i chi\n- Gweld apwyntiadau rhydd yn eich practis\n-- Slotiau bore a min nos\nNodiadau atgoffa cyn eich apwyntiad",
    },
    tags: [ACCESSIBILITY, DATA_SHARING],
    organisationIds: [CARDIFF_AND_VALE, BETSI_CADWALADR],
  }),
  item({
    id: "c0ffee00-0000-4000-8000-000000000104",
    placement: "next",
    position: 1,
    title: {
      en: "Proxy access for carers",
      cy: "Mynediad dirprwy i ofalwyr",
    },
    details: {
      en: "Consent recorded by the practice\n- Reviewed every year\nAccess ends when consent does",
      cy: null,
    },
    tags: [CYBER_SECURITY],
    organisationIds: [ALL_WALES],
  }),
  item({
    id: "c0ffee00-0000-4000-8000-000000000105",
    placement: "later",
    position: 1,
    title: { en: "Share data from wearable devices", cy: null },
  }),
  item({
    id: "c0ffee00-0000-4000-8000-000000000106",
    placement: "delivered-this-year",
    position: 1,
    title: {
      en: "Sign in with your fingerprint or face",
      cy: "Mewngofnodi gyda'ch ôl bys neu'ch wyneb",
    },
    expectedOutcome: {
      en: "One secure sign-in for every NHS Wales service.",
      cy: "Un ffordd ddiogel o fewngofnodi i bob gwasanaeth GIG Cymru.",
    },
    tags: [ACCESSIBILITY, CYBER_SECURITY],
    organisationIds: [DIGITAL_HEALTH, ALL_WALES],
  }),
  item({
    id: "c0ffee00-0000-4000-8000-000000000107",
    placement: "not-doing",
    position: 1,
    title: {
      en: "Video consultations in the app",
      cy: "Ymgynghoriadau fideo yn yr ap",
    },
  }),
]

/** Appends `count` read-only stub roadmaps titled `name` and their 1-based number. */
export function appendMoreRoadmaps(
  roadmaps: readonly RoadmapResponse[],
  count: number,
  name: string,
): readonly RoadmapResponse[] {
  return [
    ...roadmaps,
    ...Array.from({ length: count }, (_, index) => {
      const number = String(index + 1)
      return listed({
        id: `c0ffee00-0000-4000-8000-${number.padStart(12, "9")}`,
        slug: `service-${number}`,
        title: { en: `${name} ${number}`, cy: null },
      })
    }),
  ]
}

/** Renames the seeded Public Services family on matching stub roadmaps. */
export function renamePublicServicesFamily(
  roadmaps: readonly RoadmapResponse[],
  name: string,
): readonly RoadmapResponse[] {
  return roadmaps.map((roadmap) =>
    roadmap.family?.id === PUBLIC_SERVICES.id
      ? {
          ...roadmap,
          family: { ...roadmap.family, name: { en: name, cy: name } },
        }
      : roadmap,
  )
}

/** Marks the stub roadmap at `slug` read-only (`canEdit`/`canPublish`/`hasScratch` false). */
export function markRoadmapReadOnly(
  roadmaps: readonly RoadmapResponse[],
  slug: string,
): readonly RoadmapResponse[] {
  return roadmaps.map((roadmap) =>
    roadmap.slug === slug
      ? { ...roadmap, canEdit: false, canPublish: false, hasScratch: false }
      : roadmap,
  )
}

/** Marks the published stub roadmap at `slug` with unpublished shared-draft changes ahead. */
export function markRoadmapDraftAhead(
  roadmaps: readonly RoadmapResponse[],
  slug: string,
): readonly RoadmapResponse[] {
  return roadmaps.map((roadmap) =>
    roadmap.slug === slug && roadmap.publication !== null
      ? {
          ...roadmap,
          revision: roadmap.revision + 1,
          latestSnapshot: {
            id: NHS_WALES_APP_DRAFT_SNAPSHOT,
            revision: roadmap.revision + 1,
          },
          hasUnpublishedChanges: true,
        }
      : roadmap,
  )
}

/** Sets `hasScratch: true` on the stub roadmap at `slug`. */
export function markRoadmapHasScratch(
  roadmaps: readonly RoadmapResponse[],
  slug: string,
): readonly RoadmapResponse[] {
  return roadmaps.map((roadmap) =>
    roadmap.slug === slug ? { ...roadmap, hasScratch: true } : roadmap,
  )
}

/** Schema-validated `GET …/roadmaps` response. */
export function readRoadmapsList(
  roadmaps: readonly RoadmapResponse[],
): unknown {
  return zRoadmapsResponse.parse({ roadmaps: [...roadmaps] })
}

/**
 * A roadmap's items (STY-137), at the roadmap's revision, as the API lists them: in
 * page order, each placement's numbered from 1, as the database holds them. A roadmap
 * DHCW doesn't list is `null`.
 */
export function readRoadmapItems(
  roadmaps: readonly RoadmapResponse[],
  roadmapId: string,
): unknown {
  const roadmap = roadmaps.find(({ id }) => id === roadmapId)
  if (!roadmap) return null
  return zRoadmapItemsResponse.parse({
    items: roadmapId === NHS_WALES_APP ? [...NHS_WALES_APP_ITEMS] : [],
    revision: roadmap.revision,
  })
}

function privateScratchResponse(roadmap: RoadmapResponse) {
  return zGetRoadmapScratchResponse.parse({
    scratch: {
      version: "0190f1c2-0000-7000-8000-0000000000b1",
      baseRevision: roadmap.revision,
      updatedAt: "2026-12-18T09:30:00Z",
      payload: {
        roadmap: {
          title: null,
          statusLabel: {
            base: roadmap.statusLabel?.en ?? null,
            value: "Private draft status",
          },
          productLead: null,
          vision: null,
          serviceDescription: null,
          familyId: null,
          categoryId: null,
          lastUpdated: null,
        },
        items: [],
        newItems: [],
        orders: [],
        removals: [],
        newTags: [],
      },
      tags: [],
    },
  })
}

/**
 * The caller's private scratch for `roadmapId` (STY-186 S1): read-only roadmaps
 * (`!canEdit`) must never request `GET …/scratch`, so calling it for one is a
 * violation.
 */
export function readRoadmapScratch(
  roadmaps: readonly RoadmapResponse[],
  scratchOverrides: ReadonlyMap<string, ScratchOverride>,
  roadmapId: string,
  violations: string[],
): unknown {
  const roadmap = roadmaps.find(({ id }) => id === roadmapId)
  if (!roadmap) return null
  if (!roadmap.canEdit) {
    violations.push(
      `GET …/scratch called for read-only roadmap ${roadmap.slug}`,
    )
  }
  const override = scratchOverrides.get(roadmap.slug)
  if (override === "failed") {
    return readRefusal(503, "service.unavailable")
  }
  if (override === "present") {
    return privateScratchResponse(roadmap)
  }
  return zGetRoadmapScratchResponse.parse({ scratch: null })
}

/**
 * The tenant's assignments (STY-177), by roadmap slug then name: Carys leads each
 * roadmap she may edit (none `readOnly` lists), Gareth the NHS Wales App, and anyone
 * else who may be assigned (`addUnassignedLead`) none.
 * Who may be assigned only to a person whose role there may manage assignments or edit
 * roadmaps, `null` to anyone else.
 */
export function readRoadmapAssignments(
  roadmaps: readonly RoadmapResponse[],
  leads: readonly FakePerson[],
  memberships: MeResponse["memberships"],
  tenantSlug: string,
): unknown {
  const permissions =
    memberships.find((membership) => membership.tenantSlug === tenantSlug)
      ?.permissions ?? []
  return zRoadmapAssignmentsResponse.parse({
    assignments: [...roadmaps]
      .sort((a, b) => a.slug.localeCompare(b.slug))
      .flatMap((roadmap) =>
        [CARYS, GARETH]
          .filter((lead) =>
            lead === CARYS ? roadmap.canEdit : roadmap.id === NHS_WALES_APP,
          )
          .map(({ personId, displayName }) => ({
            roadmapId: roadmap.id,
            personId,
            displayName,
          })),
      ),
    assignableMembers:
      permissions.includes("assignments:manage") ||
      permissions.includes("roadmaps:edit")
        ? leads.map(({ personId, displayName }) => ({ personId, displayName }))
        : null,
  })
}
