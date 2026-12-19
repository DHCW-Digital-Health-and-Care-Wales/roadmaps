import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { ApiSession, TenantMembership } from "@/domain/auth/api-session"
import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import {
  NEVER_PUBLISHED,
  PUBLISHED_UP_TO_DATE,
  PUBLISHED_WITH_DRAFT,
} from "@/domain/roadmap/testing/test-draft-status"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"
import { DESKTOP_WIDTH } from "@/lib/use-media-query"
import { flushMicrotasks } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import { editRoadmap } from "../editing/pending-changes"
import {
  createControlledScratchRepository,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  syncRoadmapEdit,
  written,
} from "../editing/testing/controlled-scratch-repository"
import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"

const CITIZEN_SERVICES = {
  en: "Citizen Services",
  cy: "Gwasanaethau Dinasyddion",
}
const SINGLE_RECORD = { en: "Single Record", cy: "Cofnod Sengl" }

function defaultMembership(): TenantMembership {
  const [dhcw] = createTestApiSession().memberships
  if (!dhcw) throw new Error("Expected default DHCW membership")
  return dhcw
}
const membership = defaultMembership()

function sessionFor(
  permissions: TenantMembership["permissions"],
  role: TenantMembership["role"],
): ApiSession {
  return createTestApiSession({
    memberships: [{ ...membership, permissions, role }],
  })
}

const productLeadSession = sessionFor(
  ["roadmaps:create", "roadmaps:edit", "roadmaps:publish", "tags:edit"],
  {
    id: "role-lead",
    name: "Product Lead",
    systemKey: "product_lead",
  },
)

const viewerSession = sessionFor([], {
  id: "role-viewer",
  name: "Viewer",
  systemKey: "viewer",
})

const items = [
  createTestRoadmapItem("Online booking", {
    id: "0190f1c2-0000-7000-8000-0000000000a1",
  }),
]

function main() {
  return within(screen.getByRole("main"))
}

function cardFor(title: string) {
  const link = main().getByRole("link", { name: title })
  const item = link.closest("li")
  if (!item) throw new Error(`Expected card <li> for ${title}`)
  return { link, item: within(item) }
}

describe("RoadmapsPage API-mode change cues (STY-189 S1, S4, S5, D9–D14)", () => {
  it("shows 1C card cues across All and Assigned views without stage tags, keeping totals accurate and navigation in step (STY-189 S1, D4, D10; STY-219 S2)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()
    const roadmaps: Roadmap[] = [
      createTestRoadmap("nhs-wales-app", "NHS Wales App", {
        family: CITIZEN_SERVICES,
        published: true,
        canEdit: true,
        hasScratch: true,
        statusLabel: { en: "Live", cy: "Byw" },
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("patient-portal", "Patient portal", {
        family: CITIZEN_SERVICES,
        published: false,
        canEdit: true,
        hasScratch: false,
        statusLabel: { en: "Alpha", cy: "Alffa" },
        draftStatus: NEVER_PUBLISHED,
      }),
      createTestRoadmap("prescribing", "Electronic prescribing", {
        family: SINGLE_RECORD,
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        statusLabel: { en: "Live", cy: "Byw" },
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("radiology", "Radiology requests", {
        family: SINGLE_RECORD,
        published: true,
        canEdit: true,
        hasScratch: false,
        statusLabel: { en: "Beta", cy: "Beta" },
        draftStatus: PUBLISHED_UP_TO_DATE,
      }),
    ]

    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(productLeadSession),
      path: "/dhcw/",
      roadmaps,
    })

    await main().findByRole("link", { name: "NHS Wales App" })

    // Page totals stay untouched (D10).
    expect(main().getByText("4 roadmaps, 1 not published")).toBeInTheDocument()

    // Product-stage tags (Live, Alpha, Beta) are removed from cards while the service
    // Beta banner outside <main> remains untouched (D4).
    expect(main().queryByText("Live")).toBeNull()
    expect(main().queryByText("Alpha")).toBeNull()
    expect(main().queryByText("Beta")).toBeNull()

    // Card with both cues.
    const app = cardFor("NHS Wales App")
    expect(app.item.getByText("Assigned to you")).toBeInTheDocument()
    expect(app.item.getByText("Unpublished draft changes")).toBeInTheDocument()
    expect(app.item.getByText("Your private edits")).toBeInTheDocument()

    // Never-published card: Not published only, no change-status line.
    const portal = cardFor("Patient portal")
    expect(portal.item.getByText("Not published")).toBeInTheDocument()
    expect(portal.item.queryByText("Unpublished draft changes")).toBeNull()
    expect(portal.item.queryByText("Your private edits")).toBeNull()

    // Another lead's roadmap with unpublished shared draft changes: shared cue only.
    const prescribing = cardFor("Electronic prescribing")
    expect(
      prescribing.item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(prescribing.item.queryByText("Your private edits")).toBeNull()

    // Published and up to date: no change-status line.
    const radiology = cardFor("Radiology requests")
    expect(radiology.item.queryByText("Unpublished draft changes")).toBeNull()
    expect(radiology.item.queryByText("Your private edits")).toBeNull()

    // Switch to Assigned view: same 1C cues appear on assigned cards.
    await user.click(main().getByRole("button", { name: /Assigned to you/ }))
    const assignedApp = cardFor("NHS Wales App")
    expect(
      assignedApp.item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(assignedApp.item.getByText("Your private edits")).toBeInTheDocument()
    expect(
      main().queryByRole("link", { name: "Electronic prescribing" }),
    ).toBeNull()

    // Navigation agrees with the cards from the same shared change calculation (STY-219 S2, D1).
    const nav = screen.getByRole("navigation", { name: "Roadmaps" })
    expect(
      within(nav).getByRole("button", {
        name: "2 roadmaps with your private edits or unpublished draft changes",
      }),
    ).toBeInTheDocument()
    expect(
      within(nav).getByRole("link", {
        name: "NHS Wales App, Your private edits, Unpublished draft changes",
      }),
    ).toBeInTheDocument()
    expect(
      within(nav).getByRole("link", {
        name: "Electronic prescribing, Unpublished draft changes",
      }),
    ).toBeInTheDocument()
  })

  it("shows Unpublished draft changes to a Viewer and never Your private edits (S1, D6)", async () => {
    const roadmaps: Roadmap[] = [
      createTestRoadmap("shared-care", "Shared care record", {
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("patient-portal", "Patient portal", {
        published: false,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: NEVER_PUBLISHED,
      }),
    ]

    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(viewerSession),
      path: "/dhcw/",
      roadmaps,
    })

    await main().findByRole("link", { name: "Shared care record" })
    const shared = cardFor("Shared care record")
    expect(
      shared.item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(shared.item.queryByText("Your private edits")).toBeNull()
    expect(main().queryByText("Your private edits")).toBeNull()
  })

  it("updates card cues through createAppHeldState without refetching the list on confirmed sync and Discard (S4, D12–D14)", async () => {
    const scratch = createControlledScratchRepository()
    const baseRoadmap = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: true,
      canPublish: true,
      hasScratch: false,
      draftStatus: PUBLISHED_UP_TO_DATE,
    })
    const repository = createInMemoryRoadmapRepository([baseRoadmap], {
      [baseRoadmap.id]: items,
    })
    const listSpy = vi.spyOn(repository, "listRoadmaps")

    const { heldState } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(productLeadSession),
      path: "/dhcw/",
      repository,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratch.repository : null,
    })

    await main().findByRole("link", { name: "NHS Wales App" })
    expect(listSpy).toHaveBeenCalledTimes(1)
    expect(
      cardFor("NHS Wales App").item.queryByText("Your private edits"),
    ).toBeNull()

    // Confirmed PUT updates cached hasScratch and card without refetching listRoadmaps.
    const controller = heldState.scratchSync.controllerFor(
      "dhcw",
      baseRoadmap.id,
    )
    await act(async () => {
      await syncRoadmapEdit(
        controller,
        scratch,
        heldState.pendingChanges.storeFor("dhcw"),
        baseRoadmap,
        () => editRoadmap(NO_CHANGES, baseRoadmap, { title: "Draft edit 1" }),
        { items },
      )
    })
    expect(listSpy).toHaveBeenCalledTimes(1)
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    // Discard keeps Your private edits visible until server DELETE confirms (D12).
    let discarding: Promise<unknown> | undefined
    await act(async () => {
      discarding = controller?.discard()
      await flushMicrotasks()
    })
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()
    await act(async () => {
      scratch.discards[0]?.control.resolve({ status: "discarded" })
      await discarding
    })
    expect(
      cardFor("NHS Wales App").item.queryByText("Your private edits"),
    ).toBeNull()
    expect(listSpy).toHaveBeenCalledTimes(1)
  })

  it("retains the last confirmed cues beside a failed Refresh alert even when a pending scratch PUT confirms, and through session expiry (S5, D14)", async () => {
    const user = userEvent.setup()
    const scratch = createControlledScratchRepository()
    const current = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: true,
      hasScratch: false,
      draftStatus: PUBLISHED_WITH_DRAFT,
    })
    let nextError: AppError | null = null
    const baseRepo = createInMemoryRoadmapRepository([current], {
      "nhs-wales-app": items,
    })
    const repository = {
      ...baseRepo,
      listRoadmaps: vi.fn(() =>
        nextError ? Promise.reject(nextError) : Promise.resolve([current]),
      ),
    }

    const { heldState, authClient, queryClient } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(productLeadSession),
      path: "/dhcw/",
      repository,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratch.repository : null,
    })

    await main().findByRole("link", { name: "NHS Wales App" })

    // Queue a pending local edit whose scratch PUT is still in flight.
    const controller = heldState.scratchSync.controllerFor(
      "dhcw",
      "nhs-wales-app",
    )
    await act(async () => {
      const hydrating = controller?.hydrate(current, items)
      scratch.reads[0]?.control.resolve({ status: "absent" })
      await hydrating
      heldState.pendingChanges
        .storeFor("dhcw")
        .update("nhs-wales-app", () =>
          editRoadmap(NO_CHANGES, current, { title: "Pending edit" }),
        )
      await flushMicrotasks()
    })

    // Failed Refresh retains the last confirmed list + cues beside the existing alert.
    nextError = new AppError("network", { retryable: false })
    await user.click(main().getByRole("button", { name: "Refresh" }))
    expect(await main().findByRole("alert")).toBeInTheDocument()
    expect(
      cardFor("NHS Wales App").item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    // Pending scratch PUT confirming updates cached hasScratch without clearing the alert.
    await act(async () => {
      scratch.writes[0]?.control.resolve(
        written(SCRATCH_TEST_VERSION_1, SCRATCH_TEST_TIME_1),
      )
      await flushMicrotasks()
    })
    await waitFor(() => {
      expect(
        queryClient.getQueryData<readonly Roadmap[]>(
          roadmapKeysFor("dhcw").list(),
        )?.[0]?.hasScratch,
      ).toBe(true)
    })
    expect(main().getByRole("alert")).toBeInTheDocument()
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    // Session expiry retains cues for the same person and tenant; sign-out clears cache.
    act(() => {
      authClient.reportUnauthenticated()
    })
    expect(
      cardFor("NHS Wales App").item.getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(
      cardFor("NHS Wales App").item.getByText("Your private edits"),
    ).toBeInTheDocument()

    act(() => {
      authClient.disconnect()
    })
    expect(
      queryClient.getQueryData(roadmapKeysFor("dhcw").list()),
    ).toBeUndefined()
  })
})
