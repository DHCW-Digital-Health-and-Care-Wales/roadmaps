import { QueryClient } from "@tanstack/react-query"
import { describe, expect, it } from "vitest"

import {
  authScopedQueryKey,
  tenantQueryKey,
} from "@/features/auth/auth-scoped-queries"

import { isKey, roadmapKeyScope, roadmapKeysFor } from "./roadmap-queries"
import {
  cachedSnapshotMetadata,
  roadmapSnapshotsInfiniteQueryOptions,
  snapshotKeysFor,
} from "./snapshot-queries"

const PERSON_A = "019b0000-0000-7000-8000-00000000000a"
const PERSON_B = "019b0000-0000-7000-8000-00000000000b"
const SNAP_1 = "019b0000-0000-7000-8000-000000001001"
const SNAP_2 = "019b0000-0000-7000-8000-000000001002"
const ITEM_1 = "019b0000-0000-7000-8000-000000002001"
const ITEM_2 = "019b0000-0000-7000-8000-000000002002"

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

  it("isolates list queries by person, tenant, roadmap and filter with zero cursor mixing", () => {
    const keysA = snapshotKeysFor(PERSON_A, "dhcw")
    const keysB = snapshotKeysFor(PERSON_B, "dhcw")
    const keysCwm = snapshotKeysFor(PERSON_A, "cwm-aur")

    const allKey = keysA.list("app", "all")
    const publishedKey = keysA.list("app", "published")

    expect(isKey(allKey, publishedKey)).toBe(false)
    expect(isKey(allKey, keysB.list("app", "all"))).toBe(false)
    expect(isKey(allKey, keysCwm.list("app", "all"))).toBe(false)
    expect(isKey(allKey, keysA.list("other", "all"))).toBe(false)
    expect(isKey(allKey, keysA.detail("app", SNAP_1))).toBe(false)
    expect(roadmapKeyScope(allKey)).toBeUndefined()

    const roadmapPrefix = keysA.roadmap("app")
    expect(allKey.slice(0, roadmapPrefix.length)).toEqual(roadmapPrefix)
    expect(publishedKey.slice(0, roadmapPrefix.length)).toEqual(roadmapPrefix)
    expect(keysA.detail("app", SNAP_1).slice(0, roadmapPrefix.length)).toEqual(
      roadmapPrefix,
    )

    // What Compare with… offers is held the same way (STY-286).
    const listsPrefix = keysA.lists("app")
    const offersKey = keysA.offers("app", SNAP_1)
    expect(listsPrefix.slice(0, roadmapPrefix.length)).toEqual(roadmapPrefix)
    expect(offersKey.slice(0, listsPrefix.length)).toEqual(listsPrefix)
    expect(isKey(offersKey, keysA.offers("app", SNAP_2))).toBe(false)

    // So is an item's history (STY-282).
    const itemKey = keysA.itemHistory("app", ITEM_1)
    expect(itemKey.slice(0, listsPrefix.length)).toEqual(listsPrefix)
    expect(isKey(itemKey, keysA.itemHistory("app", ITEM_2))).toBe(false)
    expect(isKey(itemKey, keysB.itemHistory("app", ITEM_1))).toBe(false)
    expect(isKey(itemKey, keysCwm.itemHistory("app", ITEM_1))).toBe(false)

    // And the product details' (STY-289).
    const productKey = keysA.productHistory("app")
    expect(productKey.slice(0, listsPrefix.length)).toEqual(listsPrefix)
    expect(isKey(productKey, itemKey)).toBe(false)
    expect(isKey(productKey, keysA.productHistory("other"))).toBe(false)
    expect(isKey(productKey, keysB.productHistory("app"))).toBe(false)
    expect(isKey(productKey, keysCwm.productHistory("app"))).toBe(false)

    const options = roadmapSnapshotsInfiniteQueryOptions(
      null,
      keysA,
      { id: "app", itemsLocation: "uuid-1" },
      "published",
    )
    expect(options.initialPageParam).toBeUndefined()
    expect(
      options.getNextPageParam(
        {
          status: "loaded",
          page: { snapshots: [], nextBeforeRevision: 12 },
        },
        [],
        undefined,
        [],
      ),
    ).toBe(12)
    expect(
      options.getNextPageParam(
        {
          status: "loaded",
          page: { snapshots: [], nextBeforeRevision: null },
        },
        [],
        undefined,
        [],
      ),
    ).toBeUndefined()
    expect(
      options.getNextPageParam({ status: "not-found" }, [], undefined, []),
    ).toBeUndefined()
  })

  it("reads cached snapshot metadata from loaded list pages without fetching", () => {
    const queryClient = new QueryClient()
    const keys = snapshotKeysFor(PERSON_A, "dhcw")
    const metadata = {
      id: SNAP_1,
      revision: 4,
      kind: "save" as const,
      createdAt: "2026-10-14T10:15:00Z",
      author: { kind: "person" as const, displayName: "Carys Evans" },
      note: null,
      isPublished: false,
      isLatestDraft: false,
      lastPublishedAt: null,
    }

    expect(
      cachedSnapshotMetadata(queryClient, keys, "app", SNAP_1),
    ).toBeUndefined()

    queryClient.setQueryData(keys.list("app", "all"), {
      pages: [
        {
          status: "loaded",
          page: { snapshots: [metadata], nextBeforeRevision: null },
        },
      ],
      pageParams: [undefined],
    })

    expect(cachedSnapshotMetadata(queryClient, keys, "app", SNAP_1)).toEqual(
      metadata,
    )
    expect(
      cachedSnapshotMetadata(queryClient, keys, "app", SNAP_2),
    ).toBeUndefined()
  })
})
