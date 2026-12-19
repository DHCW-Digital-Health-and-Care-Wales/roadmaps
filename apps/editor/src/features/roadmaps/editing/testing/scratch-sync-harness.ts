import { vi } from "vitest"

import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { flushMicrotasks } from "@/test/deferred"

import type { ScratchPresenceConfirmation } from "../../hooks/roadmap-queries"
import { createWriteHoldStore } from "../../write-hold/write-hold-store"
import { editRoadmap } from "../pending-changes"
import { createPendingChangesStore } from "../pending-changes-store"
import { createScratchSyncController } from "../scratch-sync-controller"
import {
  createControlledScratchRepository,
  hydrateControllerAbsent,
  written,
} from "./controlled-scratch-repository"

export {
  SCRATCH_TEST_VERSION_1 as VERSION_1,
  SCRATCH_TEST_VERSION_2 as VERSION_2,
  SCRATCH_TEST_TIME_1 as T1,
  loaded,
  saved,
  written,
} from "./controlled-scratch-repository"

export const VERSION_3 = "0190f1c2-0000-7000-8000-0000000000b3"
export const PENDING_TAG_1 = "0190f1c2-0000-7000-8000-0000000000c1"
export const EXISTING_TAG_ID = "0190f1c2-0000-7000-8000-0000000000c2"
export const NEW_ITEM_ID = "0190f1c2-0000-7000-8000-0000000000d1"
const ITEM_1_ID = "0190f1c2-0000-7000-8000-0000000000a1"
const ITEM_2_ID = "0190f1c2-0000-7000-8000-0000000000a2"
const TAG_PATIENTS = "0190f1c2-0000-7000-8000-0000000000e1"
export const TAG_CARERS = "0190f1c2-0000-7000-8000-0000000000e2"
export const PERSON_1 = "0190f1c2-0000-7000-8000-0000000000f1"
export const PERSON_2 = "0190f1c2-0000-7000-8000-0000000000f2"

export const T2 = Date.parse("2026-12-18T10:05:00.000Z")
export const T3 = Date.parse("2026-12-18T10:10:00.000Z")

export const roadmap = createTestRoadmap("producta", "NHS Wales App", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
  canEdit: true,
  canPublish: true,
})

export const item1 = createTestRoadmapItem("Online booking", {
  id: ITEM_1_ID,
  placement: "now",
  phase: { en: "Beta", cy: "" },
  tags: [{ id: TAG_PATIENTS, en: "Patients", cy: "" }],
})
export const item2 = createTestRoadmapItem("Wearables", {
  id: ITEM_2_ID,
  placement: "next",
  phase: { en: "Discovery", cy: "" },
})
export const items = [item1, item2]

export function setup() {
  const double = createControlledScratchRepository()
  const store = createPendingChangesStore(() => items)
  const writeHold = createWriteHoldStore()
  const onUnauthenticated = vi.fn()
  const onScratchPresenceConfirmed =
    vi.fn<
      (hasScratch: boolean, confirmation: ScratchPresenceConfirmation) => void
    >()

  const controller = createScratchSyncController({
    tenantSlug: "dhcw",
    roadmapId: roadmap.id,
    store,
    repository: double.repository,
    writeHold,
    getItems: () => items,
    getPersonId: () => PERSON_1,
    onUnauthenticated,
    scratchPresence: {
      readToken: () => 0,
      confirmed: onScratchPresenceConfirmed,
    },
  })

  return {
    double,
    store,
    writeHold,
    controller,
    onUnauthenticated,
    onScratchPresenceConfirmed,
  }
}

export function hydrateAbsent(ctx: ReturnType<typeof setup>) {
  return hydrateControllerAbsent(ctx.controller, ctx.double, roadmap, items)
}

export async function syncTitle(
  ctx: ReturnType<typeof setup>,
  title: string,
  version: string,
  at: number,
) {
  ctx.store.update(roadmap.id, (c) => editRoadmap(c, roadmap, { title }))
  await flushMicrotasks()
  ctx.double.writes.at(-1)?.control.resolve(written(version, at))
  await flushMicrotasks()
}
