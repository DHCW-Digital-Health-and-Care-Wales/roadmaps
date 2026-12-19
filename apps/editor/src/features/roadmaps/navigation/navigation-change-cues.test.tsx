import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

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
import { createI18n } from "@/i18n"
import { AppError } from "@/lib/errors"
import { DESKTOP_WIDTH } from "@/lib/use-media-query"
import { flushMicrotasks } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithProviders } from "@/test/render-with-providers"

import { editRoadmap } from "../editing/pending-changes"
import {
  createControlledScratchRepository,
  syncRoadmapEdit,
} from "../editing/testing/controlled-scratch-repository"
import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"

// STY-219: API-mode navigation cues, counts, closed-family summaries, icon-free rail,
// narrowed changes filter with spelled-out reasons, snapshot draft link, focus rescue,
// announcement rules, role/access transitions and tenant/person scope isolation (S2–S6, D1–D7).

const CITIZEN_SERVICES = {
  en: "Citizen Services",
  cy: "Gwasanaethau Dinasyddion",
}
const DATA_ANALYTICS = { en: "Data & Analytics", cy: "Data a Dadansoddeg" }
const SINGLE_RECORD = { en: "Single Record", cy: "Cofnod Sengl" }
const WORKFORCE = { en: "Workforce", cy: "Gweithlu" }

function defaultMembership(): TenantMembership {
  const [dhcw] = createTestApiSession().memberships
  if (!dhcw) throw new Error("Expected default DHCW membership")
  return dhcw
}
const dhcwBase = defaultMembership()

const cwmAurMembership: TenantMembership = {
  tenantId: "0190f1c2-0000-7000-8000-000000000099",
  tenantSlug: "cwm-aur",
  name: { en: "Cwm Aur Health Board", cy: "Bwrdd Iechyd Cwm Aur" },
  role: dhcwBase.role,
  permissions: [...dhcwBase.permissions],
}

const LEAD_PERMISSIONS = [
  "roadmaps:create",
  "roadmaps:edit",
  "roadmaps:publish",
  "tags:edit",
] as const satisfies TenantMembership["permissions"]

const ADMIN_PERMISSIONS = [
  "roadmaps:create",
  "roadmaps:edit-any",
  "roadmaps:publish",
  "tags:edit",
  "lists:edit",
  "members:manage",
  "assignments:manage",
  "content:redact",
  "tenant:settings",
] as const satisfies TenantMembership["permissions"]

const carysSession = createTestApiSession({
  personId: "0190f1c2-0000-7000-8000-000000000010",
  displayName: "Carys Evans",
  memberships: [
    {
      ...dhcwBase,
      role: {
        id: "role-lead",
        name: "Product Lead",
        systemKey: "product_lead",
      },
      permissions: [...LEAD_PERMISSIONS],
    },
    cwmAurMembership,
  ],
})

const garethAdminSession = createTestApiSession({
  personId: "0190f1c2-0000-7000-8000-000000000011",
  displayName: "Gareth Davies",
  memberships: [
    {
      ...dhcwBase,
      role: { id: "role-admin", name: "Admin", systemKey: "admin" },
      permissions: [...ADMIN_PERMISSIONS],
    },
  ],
})

const huwViewerSession = createTestApiSession({
  personId: "0190f1c2-0000-7000-8000-000000000012",
  displayName: "Huw Owen",
  memberships: [
    {
      ...dhcwBase,
      role: { id: "role-viewer", name: "Viewer", systemKey: "viewer" },
      permissions: [],
    },
  ],
})

/**
 * STY-219 S4 fixture:
 * - 3 roadmaps with unpublished shared draft changes (`nhs-wales-app`, `ndr`, `shared-care`)
 * - 2 roadmaps with Carys's private edits (`nhs-wales-app` private-only, `shared-care` both)
 *   Wait: to match S4 verbatim (3 shared, 2 private, 1 in both => 4 distinct for Carys, 3 for Huw):
 *   1. `nhs-wales-app` (Citizen Services): private-only (`hasScratch: true`, `PUBLISHED_UP_TO_DATE`)
 *   2. `patient-portal` (Citizen Services): Not published alone (`published: false`, `NEVER_PUBLISHED`) — never counted
 *   3. `ndr` (Data & Analytics): shared-only (`PUBLISHED_WITH_DRAFT`)
 *   4. `prescribing` (Single Record): shared-only (`PUBLISHED_WITH_DRAFT`)
 *   5. `shared-care` (Single Record): BOTH (`hasScratch: true`, `PUBLISHED_WITH_DRAFT`)
 *   6. `rostering` (Workforce): clean published (`PUBLISHED_UP_TO_DATE`)
 */
function s4Roadmaps(canEditPrivate = true): Roadmap[] {
  return [
    createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      family: CITIZEN_SERVICES,
      colour: "#da291c",
      published: true,
      canEdit: canEditPrivate,
      hasScratch: canEditPrivate,
      draftStatus: PUBLISHED_UP_TO_DATE,
    }),
    createTestRoadmap("patient-portal", "Patient portal", {
      family: CITIZEN_SERVICES,
      colour: "#da291c",
      published: false,
      canEdit: canEditPrivate,
      hasScratch: false,
      draftStatus: NEVER_PUBLISHED,
    }),
    createTestRoadmap("ndr", "National Data Resource", {
      family: DATA_ANALYTICS,
      colour: "#00703c",
      published: true,
      canEdit: false,
      canPublish: false,
      hasScratch: false,
      draftStatus: PUBLISHED_WITH_DRAFT,
    }),
    createTestRoadmap("prescribing", "Electronic prescribing", {
      family: SINGLE_RECORD,
      colour: "#005eb8",
      published: true,
      canEdit: false,
      canPublish: false,
      hasScratch: false,
      draftStatus: PUBLISHED_WITH_DRAFT,
    }),
    createTestRoadmap("shared-care", "Shared care record", {
      family: SINGLE_RECORD,
      colour: "#005eb8",
      published: true,
      canEdit: canEditPrivate,
      hasScratch: canEditPrivate,
      draftStatus: PUBLISHED_WITH_DRAFT,
    }),
    createTestRoadmap("rostering", "Staff rostering", {
      family: WORKFORCE,
      colour: "#330072",
      published: true,
      canEdit: false,
      canPublish: false,
      hasScratch: false,
      draftStatus: PUBLISHED_UP_TO_DATE,
    }),
  ]
}

const navigation = () => screen.getByRole("navigation", { name: "Roadmaps" })

function shellLiveRegion(): HTMLElement {
  const region = document.querySelector<HTMLElement>("[aria-live=polite]")
  if (!region) throw new Error("Expected shell polite live region")
  return region
}

function cueKeysIn(element: HTMLElement): string[] {
  return Array.from(element.querySelectorAll("[data-cue]")).map(
    (node) => node.getAttribute("data-cue") ?? "",
  )
}

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe("STY-219 S4, D2, D3: distinct counts, role wording, right-aligned icons, closed families and filter reasons", () => {
  it("counts distinct roadmaps for an editor, renders 2C icons & solid swatches, names closed families by present reasons, and spells out reasons only in the changes filter", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()
    const roadmaps = s4Roadmaps(true)

    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(carysSession),
      path: "/dhcw/",
      roadmaps,
    })

    const nav = within(navigation())
    const countButton = await nav.findByRole("button", {
      name: "4 roadmaps with your private edits or unpublished draft changes",
    })
    expect(countButton).toHaveAttribute("aria-pressed", "false")
    // API mode omits the Sheets yellow dot on the count row (2C1D).
    expect(countButton.querySelector("[data-slot=unpublished-dot]")).toBeNull()
    expect(shellLiveRegion()).toHaveTextContent(
      "4 roadmaps with your private edits or unpublished draft changes",
    )

    // Right-aligned icons on roadmap rows: private-only, draft-only, both (private left of draft), clean & unpublished none.
    const appLink = nav.getByRole("link", {
      name: "NHS Wales App, Your private edits",
    })
    expect(cueKeysIn(appLink)).toEqual(["privateEdits"])
    // Solid family colour bars without inset outline ring in API-mode navigation (2C5D).
    const swatch = appLink.querySelector("[data-slot=roadmap-swatch]")
    expect(swatch).toBeInTheDocument()
    expect(swatch?.className).not.toContain("ring-1")

    const ndrLink = nav.getByRole("link", {
      name: "National Data Resource, Unpublished draft changes",
    })
    expect(cueKeysIn(ndrLink)).toEqual(["unpublishedDraft"])

    const sharedLink = nav.getByRole("link", {
      name: "Shared care record, Your private edits, Unpublished draft changes",
    })
    expect(cueKeysIn(sharedLink)).toEqual(["privateEdits", "unpublishedDraft"])

    // Never-published and clean roadmaps have no change icons and are not counted.
    const portalLink = nav.getByRole("link", { name: "Patient portal" })
    expect(cueKeysIn(portalLink)).toEqual([])
    expect(
      nav.getByRole("link", { name: "Staff rostering" }),
    ).toBeInTheDocument()
    // Reasons are not spelled out in the full unfiltered sidebar.
    expect(
      navigation().querySelector("[data-slot=navigation-change-reason]"),
    ).toBeNull()

    // Closed family rows combine cues across their roadmaps and name only present reasons (D3).
    await user.click(nav.getByRole("button", { name: "Citizen Services" }))
    const closedCitizen = nav.getByRole("button", {
      name: "Citizen Services, contains roadmaps with your private edits",
    })
    expect(cueKeysIn(closedCitizen)).toEqual(["privateEdits"])

    await user.click(nav.getByRole("button", { name: "Data & Analytics" }))
    const closedData = nav.getByRole("button", {
      name: "Data & Analytics, contains roadmaps with unpublished draft changes",
    })
    expect(cueKeysIn(closedData)).toEqual(["unpublishedDraft"])

    await user.click(nav.getByRole("button", { name: "Single Record" }))
    const closedSingle = nav.getByRole("button", {
      name: "Single Record, contains roadmaps with your private edits or unpublished draft changes",
    })
    expect(cueKeysIn(closedSingle)).toEqual([
      "privateEdits",
      "unpublishedDraft",
    ])

    await user.click(nav.getByRole("button", { name: "Workforce" }))
    const closedWorkforce = nav.getByRole("button", { name: "Workforce" })
    expect(cueKeysIn(closedWorkforce)).toEqual([])

    // Narrowing reveals matches inside closed families, shows the 4 px yellow active bar,
    // and spells out reasons below each roadmap name without duplicating the accessible name.
    await user.click(countButton)
    expect(countButton).toHaveAttribute("aria-pressed", "true")
    expect(
      countButton.querySelector("[data-slot=active-filter-bar]"),
    ).toBeInTheDocument()

    const narrowedApp = nav.getByRole("link", {
      name: "NHS Wales App, Your private edits",
    })
    expect(
      narrowedApp.querySelector("[data-slot=navigation-change-reason]"),
    ).toHaveTextContent("Your private edits")
    expect(
      narrowedApp.querySelector("[data-slot=navigation-change-reason]"),
    ).toHaveAttribute("aria-hidden", "true")

    const narrowedNdr = nav.getByRole("link", {
      name: "National Data Resource, Unpublished draft changes",
    })
    expect(
      narrowedNdr.querySelector("[data-slot=navigation-change-reason]"),
    ).toHaveTextContent("Unpublished draft changes")

    const narrowedShared = nav.getByRole("link", {
      name: "Shared care record, Your private edits, Unpublished draft changes",
    })
    expect(
      narrowedShared.querySelector("[data-slot=navigation-change-reason]"),
    ).toHaveTextContent("Your private edits · Unpublished draft changes")

    // Non-matching roadmaps are excluded while narrowed.
    expect(nav.queryByRole("link", { name: "Patient portal" })).toBeNull()
    expect(nav.queryByRole("link", { name: "Staff rostering" })).toBeNull()

    // Spaces alone do not drop the changes filter (D5, STY-063 S3).
    const search = nav.getByRole("searchbox", { name: "Search roadmaps" })
    await user.type(search, "   ")
    expect(countButton).toHaveAttribute("aria-pressed", "true")

    // Typing non-blank search replaces the changes filter and keeps normal icons without reasons (D3, D5).
    await user.clear(search)
    await user.type(search, "Shared")
    expect(countButton).toHaveAttribute("aria-pressed", "false")
    expect(
      countButton.querySelector("[data-slot=active-filter-bar]"),
    ).toBeNull()
    expect(
      navigation().querySelector("[data-slot=navigation-change-reason]"),
    ).toBeNull()
    expect(
      cueKeysIn(
        nav.getByRole("link", {
          name: "Shared care record, Your private edits, Unpublished draft changes",
        }),
      ),
    ).toEqual(["privateEdits", "unpublishedDraft"])
  })

  it("combines private and shared cues from DIFFERENT roadmaps inside one closed family (D3)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()
    const roadmaps: Roadmap[] = [
      createTestRoadmap("app-private", "Private app", {
        family: SINGLE_RECORD,
        published: true,
        canEdit: true,
        hasScratch: true,
        draftStatus: PUBLISHED_UP_TO_DATE,
      }),
      createTestRoadmap("app-draft", "Shared draft app", {
        family: SINGLE_RECORD,
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("other", "Other", {
        family: WORKFORCE,
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: PUBLISHED_UP_TO_DATE,
      }),
    ]

    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(carysSession),
      path: "/dhcw/",
      roadmaps,
    })

    const nav = within(navigation())
    await user.click(await nav.findByRole("button", { name: "Single Record" }))
    const closed = nav.getByRole("button", {
      name: "Single Record, contains roadmaps with your private edits or unpublished draft changes",
    })
    expect(cueKeysIn(closed)).toEqual(["privateEdits", "unpublishedDraft"])
  })

  it("gives an Admin with only shared draft changes editor wording, and a Viewer only shared matches and viewer wording (S4, D2)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()
    const sharedOnly = s4Roadmaps(false)

    // Gareth (Admin) has 0 private edits, 3 shared drafts -> Editor wording (D2).
    const gareth = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(garethAdminSession),
      path: "/dhcw/",
      roadmaps: sharedOnly,
    })
    expect(
      await within(navigation()).findByRole("button", {
        name: "3 roadmaps with your private edits or unpublished draft changes",
      }),
    ).toBeInTheDocument()
    gareth.unmount()

    // Huw (Viewer) sees only the 3 shared matches and Viewer wording, never private edits (S4, D2).
    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(huwViewerSession),
      path: "/dhcw/",
      roadmaps: sharedOnly,
    })
    const nav = within(navigation())
    const viewerCount = await nav.findByRole("button", {
      name: "3 roadmaps with unpublished draft changes",
    })
    await user.click(viewerCount)
    expect(nav.queryByRole("link", { name: /NHS Wales App/ })).toBeNull()
    expect(
      nav.getByRole("link", {
        name: "National Data Resource, Unpublished draft changes",
      }),
    ).toBeInTheDocument()
    expect(
      nav.getByRole("link", {
        name: "Electronic prescribing, Unpublished draft changes",
      }),
    ).toBeInTheDocument()
    expect(
      nav.getByRole("link", {
        name: "Shared care record, Unpublished draft changes",
      }),
    ).toBeInTheDocument()
    expect(navigation().querySelector("[data-cue=privateEdits]")).toBeNull()
  })

  it("swaps a roadmap's reason from private-only to shared-only on Save without announcing 4 again (S4, D6)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()
    const repository = createInMemoryRoadmapRepository(s4Roadmaps(true))

    const { queryClient, i18n } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(carysSession),
      path: "/dhcw/",
      repository,
    })

    const nav = within(navigation())
    const countButton = await nav.findByRole("button", {
      name: "4 roadmaps with your private edits or unpublished draft changes",
    })
    await user.click(countButton)

    const initialSpan = shellLiveRegion().querySelector("span")
    expect(initialSpan).toHaveTextContent(
      "4 roadmaps with your private edits or unpublished draft changes",
    )

    // Carys saves her private-only roadmap (`nhs-wales-app`): it becomes shared-only, total stays 4.
    repository.coLead((listed) => {
      const app = listed.find((r) => r.id === "nhs-wales-app")
      if (app) {
        Object.assign(app, {
          hasScratch: false,
          draftStatus: PUBLISHED_WITH_DRAFT,
        })
      }
    })
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })

    const updatedLink = await nav.findByRole("link", {
      name: "NHS Wales App, Unpublished draft changes",
    })
    expect(
      updatedLink.querySelector("[data-slot=navigation-change-reason]"),
    ).toHaveTextContent("Unpublished draft changes")
    expect(cueKeysIn(updatedLink)).toEqual(["unpublishedDraft"])
    // Same count (4) -> exact same live-region span, NOT re-announced.
    expect(shellLiveRegion().querySelector("span")).toBe(initialSpan)

    // Switching language at the same count also does NOT re-announce (D6).
    await act(async () => {
      await i18n.changeLanguage("cy")
    })
    expect(shellLiveRegion().querySelector("span")).toBe(initialSpan)
  })
})

describe("STY-219 S2: live updates, folded rail, phone drawer and both phone Menu triggers", () => {
  it("updates sidebar cues immediately on unsynced edit, confirmed sync and confirmed discard without refetching list", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const scratch = createControlledScratchRepository()
    const base = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      family: CITIZEN_SERVICES,
      published: true,
      canEdit: true,
      hasScratch: false,
      draftStatus: PUBLISHED_UP_TO_DATE,
    })
    const items = [createTestRoadmapItem("Online booking", { id: "i-1" })]
    const baseRepo = createInMemoryRoadmapRepository([base], {
      "nhs-wales-app": items,
    })
    const listSpy = vi.spyOn(baseRepo, "listRoadmaps")

    const { heldState } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(carysSession),
      path: "/dhcw/",
      repository: baseRepo,
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratch.repository : null,
    })

    const nav = within(navigation())
    await nav.findByRole("link", { name: "NHS Wales App" })
    expect(listSpy).toHaveBeenCalledTimes(1)
    expect(nav.queryByRole("link", { name: /your private edits/i })).toBeNull()

    // Live unsynced edit updates sidebar immediately, then confirmed sync keeps cue without refetching list.
    const controller = heldState.scratchSync.controllerFor(
      "dhcw",
      "nhs-wales-app",
    )
    if (!controller) throw new Error("Expected scratch controller")
    await act(async () => {
      await syncRoadmapEdit(
        controller,
        scratch,
        heldState.pendingChanges.storeFor("dhcw"),
        base,
        () => editRoadmap(NO_CHANGES, base, { title: "NHS Wales App updated" }),
        { items },
      )
    })

    expect(
      await nav.findByRole("link", {
        name: "1 roadmap with your private edits or unpublished draft changes",
      }),
    ).toBeInTheDocument()
    expect(
      nav.getByRole("link", { name: "NHS Wales App, Your private edits" }),
    ).toBeInTheDocument()
    expect(listSpy).toHaveBeenCalledTimes(1)

    // Confirmed discard removes cue immediately without refetching the list (cue stays until DELETE confirms, D12).
    let discarding: Promise<unknown> | undefined
    await act(async () => {
      discarding = controller.discard()
      await flushMicrotasks()
    })
    expect(
      nav.getByRole("link", { name: "NHS Wales App, Your private edits" }),
    ).toBeInTheDocument()
    await act(async () => {
      scratch.discards[0]?.control.resolve({ status: "discarded" })
      await discarding
    })
    await waitFor(() => {
      expect(
        nav.queryByRole("link", { name: /your private edits/i }),
      ).toBeNull()
    })
    expect(nav.getByRole("link", { name: "NHS Wales App" })).toBeInTheDocument()
    expect(listSpy).toHaveBeenCalledTimes(1)
  })

  it("renders the folded rail without row change icons, keeping initials, tooltips and accessible names, and opens narrowed with focus on the count (2C2D, D3, D5)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()

    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(carysSession),
      path: "/dhcw/",
      roadmaps: s4Roadmaps(true),
    })

    // Fold the sidebar to the rail.
    await user.click(
      within(navigation()).getByRole("button", { name: "Fold the navigation" }),
    )

    const nav = within(navigation())
    const railCount = nav.getByRole("button", {
      name: "4 roadmaps with your private edits or unpublished draft changes",
    })
    expect(railCount).toHaveTextContent("4")
    // Zero change icons on rail rows (2C2D).
    expect(
      navigation().querySelector("[data-slot=navigation-change-icons]"),
    ).toBeNull()

    // Rail accessible name begins with visible initials, followed by full name and changes.
    const railShared = nav.getByRole("link", {
      name: "SC Shared care record, Your private edits, Unpublished draft changes",
    })
    expect(
      railShared.querySelector("[data-slot=roadmap-swatch]"),
    ).toBeInTheDocument()
    await user.hover(railShared)
    expect(
      await screen.findByText(
        "Shared care record, Your private edits, Unpublished draft changes",
        { selector: "[data-slot=tooltip-content]" },
      ),
    ).toBeInTheDocument()

    // Pressing the rail count opens the full sidebar narrowed with focus on the count (D5).
    await user.click(railCount)
    const openCount = await nav.findByRole("button", {
      name: "4 roadmaps with your private edits or unpublished draft changes",
    })
    expect(openCount).toHaveAttribute("aria-pressed", "true")
    expect(openCount).toHaveFocus()
    expect(
      openCount.querySelector("[data-slot=active-filter-bar]"),
    ).toBeInTheDocument()
  })

  it("keeps both phone Menu triggers (header and stuck sticky header) and the phone drawer in step (2C2M, D2)", async () => {
    // Phone width (no DESKTOP_WIDTH) tall enough for pinned header (`(min-height: 500px)`).
    matchMediaQueries("(min-height: 500px)")
    class FakeResizeObserver implements ResizeObserver {
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver)
    const observers: IntersectionObserverCallback[] = []
    class FakeIntersectionObserver implements IntersectionObserver {
      readonly root = null
      readonly rootMargin = ""
      readonly scrollMargin = ""
      readonly thresholds = [0]
      constructor(callback: IntersectionObserverCallback) {
        observers.push(callback)
      }
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
      takeRecords(): IntersectionObserverEntry[] {
        return []
      }
    }
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver)

    const user = userEvent.setup()
    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(carysSession),
      path: "/dhcw/roadmaps/nhs-wales-app",
      roadmaps: s4Roadmaps(true),
      roadmapItems: {
        "nhs-wales-app": [createTestRoadmapItem("GP booking", { id: "i-1" })],
      },
    })

    const expectedMenuName =
      "Menu, 4 roadmaps with your private edits or unpublished draft changes"
    const headerTrigger = await within(screen.getByRole("banner")).findByRole(
      "button",
      { name: expectedMenuName },
    )
    expect(
      headerTrigger.querySelector("[data-slot=unpublished-dot]"),
    ).toBeInTheDocument()

    // Scroll past the roadmap header sentinel so the stuck secondary Menu trigger mounts.
    await screen.findByRole("heading", { level: 1, name: "NHS Wales App" })
    act(() => {
      for (const callback of observers) {
        callback(
          [
            {
              isIntersecting: false,
              boundingClientRect: { bottom: -10 } as DOMRectReadOnly,
            } as IntersectionObserverEntry,
          ],
          {} as IntersectionObserver,
        )
      }
    })

    const secondaryTrigger = await within(screen.getByRole("main")).findByRole(
      "button",
      { name: expectedMenuName },
    )
    expect(
      secondaryTrigger.querySelector("[data-slot=unpublished-dot]"),
    ).toBeInTheDocument()

    // Opening the drawer from the secondary Menu trigger shows the matching count and cues.
    await user.click(secondaryTrigger)
    const drawer = await screen.findByRole("dialog", { name: "Menu" })
    const drawerNav = within(within(drawer).getByRole("navigation"))
    const drawerCount = drawerNav.getByRole("button", {
      name: "4 roadmaps with your private edits or unpublished draft changes",
    })
    await user.click(drawerCount)
    expect(drawerCount).toHaveAttribute("aria-pressed", "true")
    expect(
      drawerNav
        .getByRole("link", {
          name: "Shared care record, Your private edits, Unpublished draft changes",
        })
        .querySelector("[data-slot=navigation-change-reason]"),
    ).toHaveTextContent("Your private edits · Unpublished draft changes")
  })

  it("leaves STY-198 pending-work / atRiskSource untouched by server-only scratch and shared draft cues (Starting point, D1)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { heldState } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(carysSession),
      path: "/dhcw/",
      roadmaps: s4Roadmaps(true),
    })

    // Navigation shows 4 matches from server-backed scratch + shared drafts.
    expect(
      await within(navigation()).findByRole("button", {
        name: "4 roadmaps with your private edits or unpublished draft changes",
      }),
    ).toBeInTheDocument()
    // Pending-work / STY-198 at-risk count stays 0 because no unsynced local tab edits exist.
    expect(heldState.scratchSync.unsyncedRoadmapCount()).toBe(0)
    expect(
      heldState.pendingChanges.storeFor("dhcw").getSnapshot().changes.size,
    ).toBe(0)
  })
})

describe("STY-219 S5, D4–D6: snapshot draft link, focus rescue, unread vs known zero, no auto-restart", () => {
  it("ends narrowing when a snapshot's parent becomes the sole match, focuses the 1-result draft link without leaving the snapshot, and renders plain text on the draft (S5)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()
    const snapId = "019b0000-0000-7000-8000-000000001001"
    const initial: Roadmap[] = [
      createTestRoadmap("nhs-wales-app", "NHS Wales App", {
        family: CITIZEN_SERVICES,
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("ndr", "National Data Resource", {
        family: DATA_ANALYTICS,
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("rostering", "Staff rostering", {
        family: WORKFORCE,
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: PUBLISHED_UP_TO_DATE,
      }),
    ]
    const repository = createInMemoryRoadmapRepository(initial, {
      "nhs-wales-app": [createTestRoadmapItem("GP booking", { id: "i-1" })],
    })

    const { queryClient, router } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(huwViewerSession),
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${snapId}`,
      repository,
      snapshotsRepositoryFor: () => ({
        getSnapshot: () => Promise.resolve({ status: "not-found" }),
        listSnapshots: () =>
          Promise.resolve({
            status: "loaded",
            page: { snapshots: [], nextBeforeRevision: null },
          }),
      }),
    })

    const nav = within(navigation())
    const filterButton = await nav.findByRole("button", {
      name: "2 roadmaps with unpublished draft changes",
    })
    await user.click(filterButton)
    expect(filterButton).toHaveAttribute("aria-pressed", "true")
    expect(filterButton).toHaveFocus()
    expect(nav.queryByRole("link", { name: "Staff rostering" })).toBeNull()

    // Refresh drops `ndr`, leaving only `nhs-wales-app` matching while Huw reads its snapshot.
    repository.coLead((listed) => {
      const ndr = listed.find((r) => r.id === "ndr")
      if (ndr) Object.assign(ndr, { draftStatus: PUBLISHED_UP_TO_DATE })
    })
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })

    // Narrowing ended, all roadmaps show, open snapshot route stayed intact, and focus moved to the 1-result draft link.
    const soleLink = await nav.findByRole("link", {
      name: "1 roadmap with unpublished draft changes",
    })
    expect(router.state.location.pathname).toBe(
      `/dhcw/roadmaps/nhs-wales-app/snapshots/${snapId}`,
    )
    expect(
      nav.getByRole("link", { name: "Staff rostering" }),
    ).toBeInTheDocument()
    expect(soleLink).toHaveAttribute("href", "/dhcw/roadmaps/nhs-wales-app")
    expect(soleLink).toHaveFocus()

    // If a second match returns later, narrowing does NOT restart automatically (D5).
    repository.coLead((listed) => {
      const ndr = listed.find((r) => r.id === "ndr")
      if (ndr) Object.assign(ndr, { draftStatus: PUBLISHED_WITH_DRAFT })
    })
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })
    const restoredButton = await nav.findByRole("button", {
      name: "2 roadmaps with unpublished draft changes",
    })
    expect(restoredButton).toHaveAttribute("aria-pressed", "false")

    // Drop back to 1 match, follow the link to the shared draft -> count is plain text there (S5, D4).
    repository.coLead((listed) => {
      const ndr = listed.find((r) => r.id === "ndr")
      if (ndr) Object.assign(ndr, { draftStatus: PUBLISHED_UP_TO_DATE })
    })
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })
    await user.click(
      await nav.findByRole("link", {
        name: "1 roadmap with unpublished draft changes",
      }),
    )
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(
        "/dhcw/roadmaps/nhs-wales-app",
      )
    })
    expect(
      nav.queryByRole("link", {
        name: "1 roadmap with unpublished draft changes",
      }),
    ).toBeNull()
    expect(
      nav.queryByRole("button", {
        name: "1 roadmap with unpublished draft changes",
      }),
    ).toBeNull()
    expect(
      nav.getByText("1 roadmap with unpublished draft changes"),
    ).toBeInTheDocument()
  })

  it("moves focus to All roadmaps when the focused filter disappears with no replacement link, and never moves unaffected focus (D6)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()
    const initial: Roadmap[] = [
      createTestRoadmap("nhs-wales-app", "NHS Wales App", {
        family: CITIZEN_SERVICES,
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("ndr", "National Data Resource", {
        family: DATA_ANALYTICS,
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
    ]
    const repository = createInMemoryRoadmapRepository(initial, {
      "nhs-wales-app": [createTestRoadmapItem("GP booking", { id: "i-1" })],
    })

    const { queryClient } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(huwViewerSession),
      path: "/dhcw/roadmaps/nhs-wales-app",
      repository,
    })

    const nav = within(navigation())
    const filterButton = await nav.findByRole("button", {
      name: "2 roadmaps with unpublished draft changes",
    })
    await user.click(filterButton)
    expect(filterButton).toHaveFocus()

    // Already on `nhs-wales-app`'s draft: dropping `ndr` renders plain text (no link), so focus goes to All roadmaps.
    repository.coLead((listed) => {
      const ndr = listed.find((r) => r.id === "ndr")
      if (ndr) Object.assign(ndr, { draftStatus: PUBLISHED_UP_TO_DATE })
    })
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })

    await waitFor(() => {
      expect(nav.getByRole("link", { name: "All roadmaps" })).toHaveFocus()
    })

    // Restore 2 matches, move focus to the search box (unaffected), then drop to 0: search box keeps focus.
    repository.coLead((listed) => {
      const ndr = listed.find((r) => r.id === "ndr")
      if (ndr) Object.assign(ndr, { draftStatus: PUBLISHED_WITH_DRAFT })
    })
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })
    await nav.findByRole("button", {
      name: "2 roadmaps with unpublished draft changes",
    })
    const search = nav.getByRole("searchbox", { name: "Search roadmaps" })
    search.focus()
    expect(search).toHaveFocus()

    repository.coLead((listed) => {
      for (const r of listed) {
        Object.assign(r, { draftStatus: PUBLISHED_UP_TO_DATE })
      }
    })
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })

    // Known zero hides the count and announces zero once, without moving unaffected focus.
    await waitFor(() => {
      expect(nav.queryByText(/unpublished draft changes/)).toBeNull()
    })
    expect(search).toHaveFocus()
    expect(shellLiveRegion()).toHaveTextContent(
      "No roadmaps with unpublished draft changes",
    )
  })

  it("never reports an unread API list as zero (D6)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const { held, release, released } = holdCall(() =>
      Promise.resolve<Roadmap[]>([]),
    )
    const baseRepo = createInMemoryRoadmapRepository([])
    const repository = {
      ...baseRepo,
      listRoadmaps: held,
    }

    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(carysSession),
      path: "/dhcw/",
      repository,
    })

    expect(shellLiveRegion()).toBeEmptyDOMElement()
    expect(
      within(navigation()).queryByText(
        /unpublished draft changes|private edits/i,
      ),
    ).toBeNull()

    await act(async () => {
      release()
      await released
      await flushMicrotasks()
    })
    expect(shellLiveRegion()).toBeEmptyDOMElement()
  })
})

describe("STY-219 S6, D7: refresh failure, same-org navigation & role downgrade, org/person scope reset", () => {
  it("retains narrowing across navigation and refresh failure, drops private cues on Editor -> Viewer while keeping >= 2 shared matches, and resets on organisation change with no leak", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()
    let failNextList = false
    const dhcwRepo = createInMemoryRoadmapRepository(s4Roadmaps(true))
    const dhcwWrapped = {
      ...dhcwRepo,
      listRoadmaps: () => {
        if (failNextList) {
          failNextList = false
          return Promise.reject(new AppError("network", { message: "offline" }))
        }
        return dhcwRepo.listRoadmaps()
      },
    }
    const cwmAurRepo = createInMemoryRoadmapRepository([
      createTestRoadmap("cwm-1", "Cwm Aur Clean", {
        published: true,
        canEdit: true,
        hasScratch: false,
        draftStatus: PUBLISHED_UP_TO_DATE,
      }),
    ])

    const { authClient, queryClient, router } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(carysSession),
      path: "/dhcw/",
      repositoryFor: (slug) => (slug === "cwm-aur" ? cwmAurRepo : dhcwWrapped),
    })

    const nav = within(navigation())
    const countButton = await nav.findByRole("button", {
      name: "4 roadmaps with your private edits or unpublished draft changes",
    })
    await user.click(countButton)
    expect(countButton).toHaveAttribute("aria-pressed", "true")

    // Narrowing persists across page navigation within the same organisation (D7).
    await act(() =>
      router.navigate({
        to: "/$tenantSlug/families",
        params: { tenantSlug: "dhcw" },
      }),
    )
    expect(countButton).toHaveAttribute("aria-pressed", "true")

    // A refresh failure keeps the last confirmed narrowed results and count (S6).
    failNextList = true
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })
    expect(countButton).toHaveAttribute("aria-pressed", "true")
    expect(
      nav.getByRole("link", { name: "NHS Wales App, Your private edits" }),
    ).toBeInTheDocument()

    // Next successful read shows Carys is now a Viewer: private cues vanish immediately,
    // wording changes to Viewer, and narrowing stays active because 3 shared matches remain (>= 2).
    const carysAsViewer: ApiSession = {
      ...carysSession,
      memberships: [
        {
          ...dhcwBase,
          role: { id: "role-viewer", name: "Viewer", systemKey: "viewer" },
          permissions: [],
        },
        cwmAurMembership,
      ],
    }
    dhcwRepo.coLead((listed) => {
      for (const r of listed) {
        Object.assign(r, {
          canEdit: false,
          canPublish: false,
          hasScratch: false,
        })
      }
    })
    act(() => {
      authClient.setState(apiConnected(carysAsViewer))
    })
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })

    const viewerCount = await nav.findByRole("button", {
      name: "3 roadmaps with unpublished draft changes",
    })
    expect(viewerCount).toHaveAttribute("aria-pressed", "true")
    expect(nav.queryByRole("link", { name: /NHS Wales App/ })).toBeNull()
    expect(navigation().querySelector("[data-cue=privateEdits]")).toBeNull()
    expect(shellLiveRegion()).toHaveTextContent(
      "3 roadmaps with unpublished draft changes",
    )

    // Changing organisation resets narrowing and spoken total with no previous-org results or total (S6, D7).
    await act(() =>
      router.navigate({
        to: "/$tenantSlug",
        params: { tenantSlug: "cwm-aur" },
      }),
    )
    expect(
      await nav.findByRole("link", { name: "Cwm Aur Clean" }),
    ).toBeInTheDocument()
    expect(
      nav.queryByRole("button", { name: /unpublished draft changes/ }),
    ).toBeNull()
    expect(shellLiveRegion()).toBeEmptyDOMElement()
  })

  it("ends narrowing when Editor -> Viewer leaves fewer than two shared matches, and resets on person change (S6, D7)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()
    const twoMixed: Roadmap[] = [
      createTestRoadmap("app-private", "NHS Wales App", {
        family: CITIZEN_SERVICES,
        published: true,
        canEdit: true,
        hasScratch: true,
        draftStatus: PUBLISHED_UP_TO_DATE,
      }),
      createTestRoadmap("ndr", "National Data Resource", {
        family: DATA_ANALYTICS,
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: PUBLISHED_WITH_DRAFT,
      }),
      createTestRoadmap("rostering", "Staff rostering", {
        family: WORKFORCE,
        published: true,
        canEdit: false,
        canPublish: false,
        hasScratch: false,
        draftStatus: PUBLISHED_UP_TO_DATE,
      }),
    ]
    const repository = createInMemoryRoadmapRepository(twoMixed)

    const { authClient, queryClient } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(carysSession),
      path: "/dhcw/",
      repository,
    })

    const nav = within(navigation())
    await user.click(
      await nav.findByRole("button", {
        name: "2 roadmaps with your private edits or unpublished draft changes",
      }),
    )
    expect(nav.queryByRole("link", { name: "Staff rostering" })).toBeNull()

    // Demote Carys to Viewer -> only 1 shared match remains -> narrowing ends immediately.
    const carysAsViewer: ApiSession = {
      ...carysSession,
      memberships: [
        {
          ...dhcwBase,
          role: { id: "role-viewer", name: "Viewer", systemKey: "viewer" },
          permissions: [],
        },
      ],
    }
    repository.coLead((listed) => {
      for (const r of listed) {
        Object.assign(r, {
          canEdit: false,
          canPublish: false,
          hasScratch: false,
        })
      }
    })
    act(() => {
      authClient.setState(apiConnected(carysAsViewer))
    })
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })

    expect(
      await nav.findByRole("link", {
        name: "1 roadmap with unpublished draft changes",
      }),
    ).toBeInTheDocument()
    expect(
      nav.getByRole("link", { name: "Staff rostering" }),
    ).toBeInTheDocument()

    // Now test person change resets narrowing while >= 2 shared matches exist.
    repository.coLead((listed) => {
      const app = listed.find((r) => r.id === "app-private")
      if (app) Object.assign(app, { draftStatus: PUBLISHED_WITH_DRAFT })
    })
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })
    const viewerFilter = await nav.findByRole("button", {
      name: "2 roadmaps with unpublished draft changes",
    })
    await user.click(viewerFilter)
    expect(viewerFilter).toHaveAttribute("aria-pressed", "true")

    // Switch person to Huw -> narrowing resets to off (D7).
    act(() => {
      authClient.setState(apiConnected(huwViewerSession))
    })
    await waitFor(() => {
      expect(
        nav.getByRole("button", {
          name: "2 roadmaps with unpublished draft changes",
        }),
      ).toHaveAttribute("aria-pressed", "false")
    })
  })

  it("removes a roadmap that stops matching immediately without navigating while narrowed, and resets on sign-out (D5, D7)", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()
    const repository = createInMemoryRoadmapRepository(s4Roadmaps(true), {
      "nhs-wales-app": [createTestRoadmapItem("GP booking", { id: "i-1" })],
    })

    const { authClient, queryClient, router } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(carysSession),
      path: "/dhcw/roadmaps/nhs-wales-app",
      repository,
    })

    const nav = within(navigation())
    await user.click(
      await nav.findByRole("button", {
        name: "4 roadmaps with your private edits or unpublished draft changes",
      }),
    )

    // The open roadmap stops matching (4 -> 3): removed from narrowed list without navigating.
    repository.coLead((listed) => {
      const app = listed.find((r) => r.id === "nhs-wales-app")
      if (app) Object.assign(app, { hasScratch: false })
    })
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      })
    })
    const narrowedThree = await nav.findByRole("button", {
      name: "3 roadmaps with your private edits or unpublished draft changes",
    })
    expect(narrowedThree).toHaveAttribute("aria-pressed", "true")
    expect(nav.queryByRole("link", { name: /NHS Wales App/ })).toBeNull()
    expect(router.state.location.pathname).toBe("/dhcw/roadmaps/nhs-wales-app")

    // Sign out and sign back in as the same person -> filter is off (D7).
    act(() => {
      authClient.setState({ status: "ready" })
    })
    await waitFor(() => {
      expect(screen.queryByRole("navigation", { name: "Roadmaps" })).toBeNull()
    })
    act(() => {
      authClient.setState(apiConnected(carysSession))
    })
    await act(() =>
      router.navigate({ to: "/$tenantSlug", params: { tenantSlug: "dhcw" } }),
    )
    const reopenedNav = await screen.findByRole("navigation", {
      name: "Roadmaps",
    })
    const afterSignIn = await within(reopenedNav).findByRole("button", {
      name: "3 roadmaps with your private edits or unpublished draft changes",
    })
    expect(afterSignIn).toHaveAttribute("aria-pressed", "false")
  })
})

describe("STY-219 S3: Welsh (cy) plurals, closed families, reasons and English-in-Welsh lang preservation", () => {
  it("formats Welsh editor and viewer counts across all plural categories", () => {
    const { t } = createI18n({ language: "cy" })
    expect(t("layout.navigation.changesEditor", { count: 0 })).toBe(
      "Dim mapiau trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
    )
    expect(t("layout.navigation.changesEditor", { count: 1 })).toBe(
      "1 map trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
    )
    expect(t("layout.navigation.changesEditor", { count: 2 })).toBe(
      "2 fap trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
    )
    expect(t("layout.navigation.changesEditor", { count: 3 })).toBe(
      "3 map trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
    )
    expect(t("layout.navigation.changesEditor", { count: 6 })).toBe(
      "6 map trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
    )
    expect(t("layout.navigation.changesEditor", { count: 7 })).toBe(
      "7 o fapiau trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
    )
    expect(t("layout.navigation.changesViewer", { count: 2 })).toBe(
      "2 fap trywydd â newidiadau drafft heb eu cyhoeddi",
    )
    expect(t("layout.navigation.menuChangesEditor", { roadmaps: 3 })).toBe(
      "Dewislen, 3 map trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
    )
  })

  it("renders Welsh navigation cues, closed-family names, narrowed reasons and preserves lang=en on English-only titles", async () => {
    matchMediaQueries(DESKTOP_WIDTH)
    const user = userEvent.setup()

    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(carysSession),
      language: "cy",
      path: "/dhcw/",
      roadmaps: s4Roadmaps(true),
    })

    const nav = within(
      screen.getByRole("navigation", { name: "Mapiau trywydd" }),
    )
    const countButton = await nav.findByRole("button", {
      name: "4 o fapiau trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
    })

    // Close Single Record in Welsh -> Welsh containsBoth accessible name.
    await user.click(nav.getByRole("button", { name: "Cofnod Sengl" }))
    expect(
      nav.getByRole("button", {
        name: "Cofnod Sengl, yn cynnwys mapiau trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
      }),
    ).toBeInTheDocument()

    // Narrow to see Welsh reasons and English-in-Welsh `lang="en"` preserved on spoken title.
    await user.click(countButton)
    const sharedLink = nav.getByRole("link", {
      name: "Shared care record, Eich golygiadau preifat, Newidiadau drafft heb eu cyhoeddi",
    })
    expect(
      sharedLink.querySelector("[data-slot=navigation-change-reason]"),
    ).toHaveTextContent(
      "Eich golygiadau preifat · Newidiadau drafft heb eu cyhoeddi",
    )
    // Spoken span carries lang="en" on the English-only title.
    expect(sharedLink.querySelector(".sr-only [lang=en]")).toHaveTextContent(
      "Shared care record",
    )
  })
})
