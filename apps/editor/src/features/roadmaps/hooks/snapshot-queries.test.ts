import { describe, expect, it } from "vitest"

import {
  authScopedQueryKey,
  tenantQueryKey,
} from "@/features/auth/auth-scoped-queries"

import { isKey, roadmapKeyScope, roadmapKeysFor } from "./roadmap-queries"
import { snapshotKeysFor } from "./snapshot-queries"

const PERSON_A = "019b0000-0000-7000-8000-00000000000a"
const PERSON_B = "019b0000-0000-7000-8000-00000000000b"
const SNAP_1 = "019b0000-0000-7000-8000-000000001001"
const SNAP_2 = "019b0000-0000-7000-8000-000000001002"

describe("snapshotKeysFor (STY-188 D14, STY-229 D1)", () => {
  it("isolates snapshot detail keys by person, tenant, roadmap and snapshotId", () => {
    const aDhcw = snapshotKeysFor(PERSON_A, "dhcw").detail("app", SNAP_1)
    const bDhcw = snapshotKeysFor(PERSON_B, "dhcw").detail("app", SNAP_1)
    const aCwm = snapshotKeysFor(PERSON_A, "cwm-aur").detail("app", SNAP_1)
    const aOtherRoadmap = snapshotKeysFor(PERSON_A, "dhcw").detail(
      "other",
      SNAP_1,
    )
    const aOtherSnap = snapshotKeysFor(PERSON_A, "dhcw").detail("app", SNAP_2)

    expect(isKey(aDhcw, bDhcw)).toBe(false)
    expect(isKey(aDhcw, aCwm)).toBe(false)
    expect(isKey(aDhcw, aOtherRoadmap)).toBe(false)
    expect(isKey(aDhcw, aOtherSnap)).toBe(false)
  })

  it("sits under tenantQueryKey and authScopedQueryKey so sign-out, person-mismatch and tenant-removal drop it", () => {
    const key = snapshotKeysFor(PERSON_A, "dhcw").detail("app", SNAP_1)
    const tenantPrefix = tenantQueryKey("dhcw")

    expect(key.slice(0, authScopedQueryKey.length)).toEqual(authScopedQueryKey)
    expect(key.slice(0, tenantPrefix.length)).toEqual(tenantPrefix)
  })

  it("stays completely separate from draft roadmapKeysFor and roadmapKeyScope", () => {
    const snapKey = snapshotKeysFor(PERSON_A, "dhcw").detail("app", SNAP_1)
    const draftItemsKey = roadmapKeysFor("dhcw").items("app")
    const draftListKey = roadmapKeysFor("dhcw").list()

    expect(roadmapKeyScope(snapKey)).toBeUndefined()
    expect(isKey(snapKey, draftItemsKey)).toBe(false)
    expect(isKey(snapKey, draftListKey)).toBe(false)
  })
})
