import { screen } from "@testing-library/react"
import { createRef } from "react"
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

function renderHeader(roadmap: Roadmap) {
  return renderWithI18n(
    <AuthContext value={createFakeAuthClient(connected)}>
      <ReconnectRequestContext value={() => undefined}>
        <RoadmapHeader
          roadmap={roadmap}
          title={roadmap.title}
          titleChanged={false}
          heading={createRef<HTMLHeadingElement>()}
          publishedState={TRIGGER}
          details={<p>Facts line</p>}
          access={<p>Assigned leads line</p>}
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
    </AuthContext>,
  )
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
    "renders 3A4 NotPublishedNotice with Publish roadmap only when canPublish=$canPublish",
    ({ canPublish, showsPublishButton }) => {
      const roadmap = createTestRoadmap("ndr", "National Data Resource", {
        published: false,
        canEdit: canPublish,
        canPublish,
        draftStatus: {
          latestSnapshotId: SNAP_1,
          publication: null,
          hasUnpublishedChanges: false,
        },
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
})
