import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createRef, type ReactNode } from "react"
import { describe, expect, it } from "vitest"

import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AuthContext } from "@/features/auth/auth-context"
import { ReconnectRequestContext } from "@/features/auth/session-action"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import { TABLET_WIDTH } from "@/lib/use-media-query"
import { connected } from "@/test/connected-state"
import { matchMediaQueries } from "@/test/media-query"
import { renderWithI18n } from "@/test/render-with-i18n"

import type { PublishedStateTrigger } from "../editing/published-state-action"
import { expectOpeningFocus } from "../testing/opening-focus"
import { RoadmapHeader, type RoadmapHeaderProps } from "./roadmap-header"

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
  readonly assignedLeads?: RoadmapHeaderProps["assignedLeads"]
  readonly history?: RoadmapHeaderProps["history"]
}

function headerTree(roadmap: Roadmap, options: HeaderRenderOptions = {}) {
  const {
    publicationActions,
    hasPrivateEdits,
    publishedState = TRIGGER,
    assignedLeads,
    history,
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
          assignedLeads={assignedLeads}
          history={history}
          fetching={false}
          onRefresh={() => undefined}
          onEditRoadmap={() => undefined}
          addItemButton={createRef<HTMLButtonElement>()}
          canAddItem
          onAddItem={() => undefined}
          itemsView="cards"
          onChooseView={() => undefined}
          pageViewSwitch={createRef<HTMLElement>()}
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

describe("Focus as the member's access or the page's width changes (STY-306 S3, D4)", () => {
  const LEADS = { count: 1, onShow: () => undefined }
  const NONE = { canEdit: false, canPublish: false }
  const treeFor = (
    rights: { canEdit: boolean; canPublish: boolean },
    assignedLeads?: typeof LEADS,
  ) =>
    headerTree(createTestRoadmap("ndr", "National Data Resource", rights), {
      assignedLeads,
    })
  const button = (name: string) => screen.getByRole("button", { name })

  it.each([
    { right: "edit", rights: { canEdit: true, canPublish: false } },
    { right: "publish", rights: { canEdit: false, canPublish: true } },
    { right: "manage the leads of", rights: NONE, leads: LEADS },
  ])(
    "goes between Refresh and Manage as they gain and lose only the right to $right it",
    ({ rights, leads }) => {
      const { rerender } = renderWithI18n(treeFor(NONE))
      button("Refresh").focus()

      rerender(treeFor(rights, leads))
      expect(button("Manage")).toHaveFocus()

      rerender(treeFor(NONE))
      expect(button("Refresh")).toHaveFocus()
    },
  )

  it("stays in Manage's open menu, which still says it is open, as History leaves it for the header (STY-316 S13)", async () => {
    const user = userEvent.setup()
    const tree = () =>
      headerTree(createTestRoadmap("ndr", "National Data Resource"), {
        assignedLeads: LEADS,
        history: { ref: createRef(), onOpenHistory: () => undefined },
      })
    const { rerender } = renderWithI18n(tree())
    const manage = button("Manage")
    await user.click(manage)
    await expectOpeningFocus(() => screen.getByRole("menu"))

    matchMediaQueries(TABLET_WIDTH)
    rerender(tree())

    expect(screen.queryByRole("menuitem", { name: "History" })).toBeNull()
    expect(manage).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByRole("menu")).toContainElement(
      document.activeElement as HTMLElement,
    )
  })

  it("goes from the open menu to Refresh", async () => {
    const user = userEvent.setup()
    const { rerender } = renderWithI18n(treeFor(NONE, LEADS))
    await user.click(button("Manage"))
    await expectOpeningFocus(() => screen.getByRole("menu"))

    rerender(treeFor(NONE))

    expect(screen.queryByRole("menu")).toBeNull()
    expect(button("Refresh")).toHaveFocus()
  })

  it("stays in the open menu while the member may still manage something", async () => {
    const user = userEvent.setup()
    const { rerender } = renderWithI18n(
      treeFor({ canEdit: true, canPublish: true }),
    )
    button("Manage").focus()
    await user.keyboard("{Enter}")
    await expectOpeningFocus(() =>
      screen.getByRole("menuitem", { name: "Edit product details" }),
    )

    rerender(treeFor({ canEdit: false, canPublish: true }))

    expect(
      screen.queryByRole("menuitem", { name: "Edit product details" }),
    ).toBeNull()
    await waitFor(() => {
      expect(screen.getByRole("menu")).toContainElement(
        document.activeElement as HTMLElement,
      )
    })
  })

  it("goes from Add an item to Manage or Refresh, and leaves focus elsewhere alone", () => {
    const { rerender } = renderWithI18n(
      treeFor({ canEdit: true, canPublish: true }),
    )
    button("Add an item").focus()
    rerender(treeFor({ canEdit: false, canPublish: true }))
    expect(button("Manage")).toHaveFocus()

    button("Compact view").focus()
    rerender(treeFor(NONE))
    expect(button("Compact view")).toHaveFocus()
  })
})
