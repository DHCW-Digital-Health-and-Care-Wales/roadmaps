import { screen } from "@testing-library/react"
import { createRef, type ReactNode } from "react"
import { describe, expect, it } from "vitest"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AuthContext } from "@/features/auth/auth-context"
import { ReconnectRequestContext } from "@/features/auth/session-action"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import { connected } from "@/test/connected-state"
import { renderWithI18n } from "@/test/render-with-i18n"

import type { PublishedStateTrigger } from "../editing/published-state-action"
import { RoadmapHeader } from "./roadmap-header"

const SNAP_1 = "0190f1c2-0000-7000-8000-000000000001"
const SNAP_2 = "0190f1c2-0000-7000-8000-000000000002"
const PUBLISHED_AT = "2026-12-10T12:00:00Z"

const TRIGGER: PublishedStateTrigger = {
  publishing: true,
  available: true,
  pending: false,
  ask: () => undefined,
}

interface HeaderRenderOptions {
  readonly publicationActions?: ReactNode
  readonly hasPrivateEdits?: boolean | undefined
  readonly publishedState?: PublishedStateTrigger
}

function headerTree(roadmap: Roadmap, options: HeaderRenderOptions = {}) {
  const {
    publicationActions,
    hasPrivateEdits,
    publishedState = TRIGGER,
  } = options
  return (
    <AuthContext value={createFakeAuthClient(connected)}>
      <ReconnectRequestContext value={() => undefined}>
        <RoadmapHeader
          roadmap={roadmap}
          title={roadmap.title}
          titleChanged={false}
          heading={createRef<HTMLHeadingElement>()}
          publishedState={publishedState}
          details={<p>Facts line</p>}
          access={<p>Assigned leads line</p>}
          hasPrivateEdits={hasPrivateEdits}
          publicationActions={publicationActions}
          fetching={false}
          onRefresh={() => undefined}
          onEditRoadmap={() => undefined}
          addItemButton={createRef<HTMLButtonElement>()}
          canAddItem
          onAddItem={() => undefined}
          itemsView="cards"
          onChooseView={() => undefined}
        />
      </ReconnectRequestContext>
    </AuthContext>
  )
}

function renderHeader(roadmap: Roadmap, options?: HeaderRenderOptions) {
  return renderWithI18n(headerTree(roadmap, options))
}

describe("RoadmapHeader 3A publication status slot (STY-228)", () => {
  it("places 3A1 directly after Assigned leads inside detailsBlock without Publish roadmap", () => {
    const roadmap = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: true,
      canPublish: true,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
        hasUnpublishedChanges: false,
      },
    })

    renderHeader(roadmap)

    const leads = screen.getByText("Assigned leads line")
    const status = screen.getByText(/No unpublished draft changes\./)
    expect(leads.nextElementSibling).toContainElement(status)
    expect(screen.queryByRole("button", { name: "Publish roadmap" })).toBeNull()
  })

  it("places 3A2 directly after Assigned leads inside detailsBlock without Publish roadmap even when canPublish", () => {
    const roadmap = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: true,
      canPublish: true,
      draftStatus: {
        latestSnapshotId: SNAP_2,
        publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
        hasUnpublishedChanges: true,
      },
    })

    renderHeader(roadmap)

    const leads = screen.getByText("Assigned leads line")
    const status = screen.getByText("Unpublished draft changes")
    expect(leads.nextElementSibling).toContainElement(status)
    expect(screen.queryByRole("button", { name: "Publish roadmap" })).toBeNull()
  })

  it.each([
    { canPublish: true, showsPublishButton: true },
    { canPublish: false, showsPublishButton: false },
  ])(
    "renders the Sheets notice with Publish roadmap only when canPublish=$canPublish",
    ({ canPublish, showsPublishButton }) => {
      const roadmap = createTestRoadmap("ndr", "National Data Resource", {
        published: false,
        canEdit: canPublish,
        canPublish,
      })

      renderHeader(roadmap)

      expect(screen.getByText("Not published")).toBeInTheDocument()
      expect(
        screen.queryByRole("button", { name: "Publish roadmap" }) !== null,
      ).toBe(showsPublishButton)
    },
  )

  it("leaves published Google Sheets roadmaps (draftStatus undefined) with no extra status cue", () => {
    const roadmap = createTestRoadmap("producta", "Product A roadmap", {
      published: true,
      canEdit: true,
      canPublish: true,
    })

    renderHeader(roadmap)

    expect(screen.queryByText(/No unpublished draft changes/)).toBeNull()
    expect(screen.queryByText("Unpublished draft changes")).toBeNull()
    expect(screen.queryByText("Not published")).toBeNull()
  })

  it("renders publicationActions in 3A1 and 3A2, and omits them in 3A4 and Google Sheets mode (STY-229 D2)", () => {
    const viewPublished = (
      <a href="#/dhcw/roadmaps/nhs-wales-app/snapshots/1">
        View published version
      </a>
    )
    // Published up-to-date (3A1) shows publicationActions.
    const upToDate = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: false,
      canPublish: false,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
        hasUnpublishedChanges: false,
      },
    })
    const { rerender } = renderHeader(upToDate, {
      publicationActions: viewPublished,
    })
    expect(
      screen.getByRole("link", { name: "View published version" }),
    ).toBeInTheDocument()

    // Published with unpublished draft changes (3A2) also shows publicationActions.
    const draftAhead = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: false,
      canPublish: false,
      draftStatus: {
        latestSnapshotId: SNAP_2,
        publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
        hasUnpublishedChanges: true,
      },
    })
    rerender(headerTree(draftAhead, { publicationActions: viewPublished }))
    expect(
      screen.getByRole("link", { name: "View published version" }),
    ).toBeInTheDocument()

    // Unpublished 3A4 omits publicationActions even when passed.
    const unpublished = createTestRoadmap("ndr", "National Data Resource", {
      published: false,
      canEdit: false,
      canPublish: false,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: null,
        hasUnpublishedChanges: false,
      },
    })
    rerender(headerTree(unpublished, { publicationActions: viewPublished }))
    expect(
      screen.queryByRole("link", { name: "View published version" }),
    ).toBeNull()

    // Published Google Sheets roadmap (draftStatus omitted) renders no status strip or action.
    const sheetsPublished = createTestRoadmap("sheets-app", "Sheets App", {
      published: true,
      canEdit: true,
      canPublish: true,
    })
    rerender(headerTree(sheetsPublished, { publicationActions: viewPublished }))
    expect(
      screen.queryByRole("link", { name: "View published version" }),
    ).toBeNull()
  })

  it("wires hasPrivateEdits into 3A2 draft-ahead and reverts to shared-draft copy when false (STY-249 S1)", () => {
    const draftAhead = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: true,
      canPublish: true,
      draftStatus: {
        latestSnapshotId: SNAP_2,
        publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
        hasUnpublishedChanges: true,
      },
    })

    const { rerender } = renderHeader(draftAhead, { hasPrivateEdits: true })
    expect(screen.getByText("Unpublished changes")).toBeInTheDocument()
    expect(
      screen.getByText(
        "You're viewing the latest shared draft and your private edits. The public site shows the version published on 10 December 2026.",
      ),
    ).toBeInTheDocument()

    rerender(headerTree(draftAhead, { hasPrivateEdits: false }))
    expect(screen.getByText("Unpublished draft changes")).toBeInTheDocument()
    expect(screen.queryByText("Unpublished changes")).toBeNull()
  })

  it("renders Publish roadmap without a leading icon and keeps focusable-when-disabled behaviour (STY-249 S2, D4)", () => {
    const unpublished = createTestRoadmap("ndr", "National Data Resource", {
      published: false,
      canEdit: true,
      canPublish: true,
    })

    const { rerender } = renderHeader(unpublished)
    const publishButton = screen.getByRole("button", {
      name: "Publish roadmap",
    })
    expect(publishButton.querySelector("svg")).toBeNull()

    // Focusable-when-disabled behaviour stays intact.
    rerender(
      headerTree(unpublished, {
        publishedState: { ...TRIGGER, available: false },
      }),
    )
    const disabledButton = screen.getByRole("button", {
      name: "Publish roadmap",
    })
    expect(disabledButton).toHaveAttribute("aria-disabled", "true")
    expect(disabledButton).not.toBeDisabled()
  })
})
