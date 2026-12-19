import { act, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import type { Language } from "@/i18n"
import { flushMicrotasks } from "@/test/deferred"
import { renderInScope } from "@/test/render-with-providers"

import { editRoadmap } from "../editing/pending-changes"
import {
  createControlledScratchRepository,
  hydrateControllerAbsent,
} from "../editing/testing/controlled-scratch-repository"
import { RoadmapCard } from "./roadmap-card"

const PUBLISHED_UP_TO_DATE = {
  latestSnapshotId: "snap-1",
  publication: { snapshotId: "snap-1", publishedAt: "2026-12-10T09:00:00Z" },
  hasUnpublishedChanges: false,
} as const

const PUBLISHED_WITH_DRAFT = {
  latestSnapshotId: "snap-2",
  publication: { snapshotId: "snap-1", publishedAt: "2026-12-10T09:00:00Z" },
  hasUnpublishedChanges: true,
} as const

const NEVER_PUBLISHED = {
  latestSnapshotId: "snap-1",
  publication: null,
  hasUnpublishedChanges: false,
} as const

const session = createTestApiSession()

async function renderApiCard(
  roadmap: Roadmap,
  options: {
    tagsAssigned?: boolean
    showsFamily?: boolean
    language?: Language
  } = {},
) {
  const rendered = await renderInScope(
    <RoadmapCard
      roadmap={roadmap}
      tagsAssigned={options.tagsAssigned}
      showsFamily={options.showsFamily}
    />,
    {
      authMode: "api",
      authState: apiConnected(session),
      scope: "dhcw",
      ...(options.language ? { language: options.language } : {}),
    },
  )
  const link = await screen.findByRole("link")
  return { ...rendered, link }
}

describe("RoadmapCard API-mode change cues (STY-189 S1, S3, D4–D6, D10)", () => {
  it("drops product-stage tags in API mode while keeping Google Sheets badges and ChangedTag intact", async () => {
    const roadmap = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: true,
      hasScratch: false,
      statusLabel: { en: "Live", cy: "Byw" },
      draftStatus: PUBLISHED_UP_TO_DATE,
    })

    const apiView = await renderApiCard(roadmap)
    expect(screen.queryByText("Live")).toBeNull()
    expect(screen.queryByText("Unpublished draft changes")).toBeNull()
    expect(screen.queryByText("Your private edits")).toBeNull()
    apiView.unmount()

    const sheetsView = await renderInScope(<RoadmapCard roadmap={roadmap} />, {
      authMode: "sheets",
      authState: { status: "connected", expiresAt: Date.now() + 60_000 },
    })
    act(() => {
      sheetsView.heldState.pendingChanges
        .storeFor(null)
        .update(roadmap.id, () =>
          editRoadmap(NO_CHANGES, roadmap, { title: "Edited in Sheets" }),
        )
    })
    expect(screen.getByText("Live")).toBeInTheDocument()
    expect(screen.getByText("Unpublished changes")).toBeInTheDocument()
    expect(screen.queryByText("Your private edits")).toBeNull()
    expect(screen.queryByText("Unpublished draft changes")).toBeNull()
  })

  it("shows Unpublished draft changes before Your private edits on a separate line with a single link and non-duplicative accessible description", async () => {
    const roadmap = createTestRoadmap("shared-care", "Shared care record", {
      published: true,
      canEdit: true,
      hasScratch: true,
      statusLabel: { en: "Beta", cy: "Beta" },
      category: { en: "Clinical", cy: "Clinigol" },
      lastUpdated: "2026-12-12",
      draftStatus: PUBLISHED_WITH_DRAFT,
    })

    const { link, container } = await renderApiCard(roadmap, {
      tagsAssigned: true,
    })

    // Single link named by title alone (D10).
    expect(screen.getAllByRole("link")).toHaveLength(1)
    expect(link).toHaveAccessibleName("Shared care record")
    expect(screen.queryByText("Beta")).toBeNull()

    const sharedCue = screen.getByText("Unpublished draft changes")
    const privateCue = screen.getByText("Your private edits")
    expect(
      sharedCue.compareDocumentPosition(privateCue) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    // Both cue icons are decorative.
    for (const icon of container.querySelectorAll("svg")) {
      expect(icon).toHaveAttribute("aria-hidden", "true")
    }

    // Accessible description speaks each fact once in reading order, without duplication.
    expect(link).toHaveAccessibleDescription(
      "Clinical Assigned to you Unpublished draft changes Your private edits Updated 12 December 2026",
    )
    const describedByIds =
      link.getAttribute("aria-describedby")?.split(" ") ?? []
    expect(new Set(describedByIds).size).toBe(describedByIds.length)
  })

  it("shows Not published without Unpublished draft changes, and still allows Your private edits on an unpublished roadmap", async () => {
    const unpublishedWithPrivate = createTestRoadmap(
      "care-records",
      "Care records",
      {
        published: false,
        canEdit: true,
        hasScratch: true,
        draftStatus: NEVER_PUBLISHED,
      },
    )

    const { link } = await renderApiCard(unpublishedWithPrivate)

    expect(screen.getByText("Not published")).toBeInTheDocument()
    expect(screen.queryByText("Unpublished draft changes")).toBeNull()
    expect(screen.getByText("Your private edits")).toBeInTheDocument()
    expect(link).toHaveAccessibleDescription("Not published Your private edits")
  })

  it("renders natural Welsh labels for both cues without duplication (S3)", async () => {
    const roadmap = createTestRoadmap("shared-care", "Shared care record", {
      title: { en: "Shared care record", cy: "Cofnod gofal a rennir" },
      published: true,
      canEdit: true,
      hasScratch: true,
      draftStatus: PUBLISHED_WITH_DRAFT,
    })

    const { link } = await renderApiCard(roadmap, { language: "cy" })

    expect(link).toHaveAccessibleName("Cofnod gofal a rennir")
    expect(
      screen.getByText("Newidiadau drafft heb eu cyhoeddi"),
    ).toBeInTheDocument()
    expect(screen.getByText("Eich golygiadau preifat")).toBeInTheDocument()
    expect(link).toHaveAccessibleDescription(
      "Newidiadau drafft heb eu cyhoeddi Eich golygiadau preifat",
    )
  })

  it("reconciles live unsynced local edits on a standalone API-mode card and suppresses private edits for Viewers", async () => {
    const scratch = createControlledScratchRepository()
    const items = [createTestRoadmapItem("Online booking")]
    const editable = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: true,
      hasScratch: false,
      draftStatus: PUBLISHED_UP_TO_DATE,
    })

    const rendered = await renderInScope(<RoadmapCard roadmap={editable} />, {
      authMode: "api",
      authState: apiConnected(session),
      scope: "dhcw",
      scratchRepositoryFor: (tenant) =>
        tenant === "dhcw" ? scratch.repository : null,
    })

    expect(screen.queryByText("Your private edits")).toBeNull()
    const controller = rendered.heldState.scratchSync.controllerFor(
      "dhcw",
      editable.id,
    )
    await act(async () => {
      await hydrateControllerAbsent(controller, scratch, editable, items)
      rendered.heldState.pendingChanges
        .storeFor("dhcw")
        .update(editable.id, () =>
          editRoadmap(NO_CHANGES, editable, { title: "Unsynced edit" }),
        )
      await flushMicrotasks()
    })

    expect(screen.getByText("Your private edits")).toBeInTheDocument()
    rendered.unmount()

    // Viewer (canEdit: false) sees Unpublished draft changes only, never Your private edits.
    const viewerRoadmap = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: false,
      canPublish: false,
      hasScratch: false,
      draftStatus: PUBLISHED_WITH_DRAFT,
    })
    const viewerCard = await renderApiCard(viewerRoadmap)
    const card = viewerCard.link.parentElement
    if (!card) throw new Error("Expected card container")
    expect(
      within(card).getByText("Unpublished draft changes"),
    ).toBeInTheDocument()
    expect(within(card).queryByText("Your private edits")).toBeNull()
  })
})
