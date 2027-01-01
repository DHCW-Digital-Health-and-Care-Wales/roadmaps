import { waitFor } from "@testing-library/react"
import { expect, it } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { renderHookWithProviders } from "@/test/render-with-providers"

import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { useTenantTags } from "./use-tenant-tags"

it("gives the same answer on each render until the tags are read again, so what is built from it is kept (STY-253)", async () => {
  const { result, rerender } = renderHookWithProviders(
    () => useTenantTags(true),
    {
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      scope: () => "dhcw",
      repository: createInMemoryRoadmapRepository(
        [],
        {},
        { tags: [{ id: "tag", en: "Carers", cy: "" }] },
      ),
    },
  )
  await waitFor(() => {
    expect(result.current.settled).toBe(true)
  })
  const read = result.current
  expect([...read.tenant.byName.keys()]).toEqual(["carers"])

  rerender()

  expect(result.current).toBe(read)
})
