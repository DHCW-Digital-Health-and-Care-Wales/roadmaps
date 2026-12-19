import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createRef, type ReactNode } from "react"
import { describe, expect, it } from "vitest"

import { buttonVariants } from "@/components/ui/button"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { AuthContext } from "@/features/auth/auth-context"
import { ReconnectRequestContext } from "@/features/auth/session-action"
import { createFakeAuthClient } from "@/features/auth/testing/fake-auth-client"
import { cn } from "@/lib/utils"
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

function headerTree(
  roadmap: Roadmap,
  publicationActions?: ReactNode,
  historyAction?: ReactNode,
  publishLatestAction?: ReactNode,
  {
    hasPrivateEdits,
    publishedState = TRIGGER,
  }: {
    readonly hasPrivateEdits?: boolean | undefined
    readonly publishedState?: PublishedStateTrigger
  } = {},
) {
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
          historyAction={historyAction}
          publishLatestAction={publishLatestAction}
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

function renderHeader(
  roadmap: Roadmap,
  publicationActions?: ReactNode,
  historyAction?: ReactNode,
  publishLatestAction?: ReactNode,
  options?: {
    readonly hasPrivateEdits?: boolean | undefined
    readonly publishedState?: PublishedStateTrigger
    readonly language?: "en" | "cy"
  },
) {
  return renderWithI18n(
    headerTree(
      roadmap,
      publicationActions,
      historyAction,
      publishLatestAction,
      options,
    ),
    options?.language ? { language: options.language } : undefined,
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
    const { rerender } = renderHeader(upToDate, viewPublished)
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
    rerender(headerTree(draftAhead, viewPublished))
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
    rerender(headerTree(unpublished, viewPublished))
    expect(
      screen.queryByRole("link", { name: "View published version" }),
    ).toBeNull()

    // Published Google Sheets roadmap (draftStatus omitted) renders no status strip or action.
    const sheetsPublished = createTestRoadmap("sheets-app", "Sheets App", {
      published: true,
      canEdit: true,
      canPublish: true,
    })
    rerender(headerTree(sheetsPublished, viewPublished))
    expect(
      screen.queryByRole("link", { name: "View published version" }),
    ).toBeNull()
  })

  it("renders historyAction across 3A1, 3A2 and unpublished 3A4 (with or without Publish roadmap) while staying absent on published Sheets roadmaps (STY-188 D8, D17)", () => {
    const viewPublished = (
      <a href="#/dhcw/roadmaps/nhs-wales-app/snapshots/1">
        View published version
      </a>
    )
    const snapshotsButton = <button type="button">Snapshots</button>

    // 3A2 published draft-ahead: both View published version and Snapshots.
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
    const { rerender } = renderHeader(
      draftAhead,
      viewPublished,
      snapshotsButton,
    )
    expect(
      screen.getByRole("link", { name: "View published version" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Snapshots" }),
    ).toBeInTheDocument()

    // 3A4 unpublished with canPublish=true: Snapshots beside Publish roadmap (no View published version).
    const unpublishedPublisher = createTestRoadmap(
      "ndr",
      "National Data Resource",
      {
        published: false,
        canEdit: true,
        canPublish: true,
        draftStatus: {
          latestSnapshotId: SNAP_1,
          publication: null,
          hasUnpublishedChanges: false,
        },
      },
    )
    rerender(headerTree(unpublishedPublisher, viewPublished, snapshotsButton))
    expect(
      screen.getByRole("button", { name: "Snapshots" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Publish roadmap" }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("link", { name: "View published version" }),
    ).toBeNull()

    // 3A4 unpublished with canPublish=false (Viewer): Snapshots alone.
    rerender(
      headerTree(
        { ...unpublishedPublisher, canEdit: false, canPublish: false },
        undefined,
        snapshotsButton,
      ),
    )
    expect(
      screen.getByRole("button", { name: "Snapshots" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Publish roadmap" })).toBeNull()

    // Published Google Sheets roadmap (draftStatus omitted): renders nothing.
    const sheetsPublished = createTestRoadmap("sheets-app", "Sheets App", {
      published: true,
      canEdit: true,
      canPublish: true,
    })
    rerender(headerTree(sheetsPublished, undefined, snapshotsButton))
    expect(screen.queryByRole("button", { name: "Snapshots" })).toBeNull()
  })

  it("renders publishLatestAction only on 3A2 draft-ahead, never on 3A1, 3A4 or Google Sheets mode (STY-218 D2)", () => {
    const publishLatest = (
      <a href="#/dhcw/roadmaps/nhs-wales-app/snapshots/2">Publish latest</a>
    )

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
    const { rerender } = renderHeader(
      draftAhead,
      undefined,
      undefined,
      publishLatest,
    )
    expect(
      screen.getByRole("link", { name: "Publish latest" }),
    ).toBeInTheDocument()

    // 3A1 up-to-date omits Publish latest even if passed.
    const upToDate: Roadmap = {
      ...draftAhead,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
        hasUnpublishedChanges: false,
      },
    }
    rerender(headerTree(upToDate, undefined, undefined, publishLatest))
    expect(screen.queryByRole("link", { name: "Publish latest" })).toBeNull()

    // 3A4 unpublished omits Publish latest.
    const unpublished: Roadmap = {
      ...draftAhead,
      published: false,
      draftStatus: {
        latestSnapshotId: SNAP_2,
        publication: null,
        hasUnpublishedChanges: true,
      },
    }
    rerender(headerTree(unpublished, undefined, undefined, publishLatest))
    expect(screen.queryByRole("link", { name: "Publish latest" })).toBeNull()

    // Published Google Sheets roadmap omits Publish latest.
    const sheetsPublished = createTestRoadmap("sheets-app", "Sheets App", {
      published: true,
      canEdit: true,
      canPublish: true,
    })
    rerender(headerTree(sheetsPublished, undefined, undefined, publishLatest))
    expect(screen.queryByRole("link", { name: "Publish latest" })).toBeNull()
  })

  it("wires hasPrivateEdits into 3A2 draft-ahead while keeping trailing actions intact and leaving 3A1/3A4 unchanged (STY-249 S1, D2)", () => {
    const viewPublished = <a href="#/published">View published version</a>
    const snapshotsButton = <button type="button">Snapshots</button>
    const publishLatest = <a href="#/latest">Publish latest</a>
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

    const { rerender } = renderHeader(
      draftAhead,
      viewPublished,
      snapshotsButton,
      publishLatest,
      { hasPrivateEdits: true },
    )
    expect(screen.getByText("Unpublished changes")).toBeInTheDocument()
    expect(
      screen.getByText(
        "You're viewing the latest shared draft and your private edits. The public site shows the version published on 10 December 2026.",
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "View published version" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Snapshots" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Publish latest" }),
    ).toBeInTheDocument()

    rerender(
      headerTree(draftAhead, viewPublished, snapshotsButton, publishLatest, {
        hasPrivateEdits: false,
      }),
    )
    expect(screen.getByText("Unpublished draft changes")).toBeInTheDocument()
    expect(screen.queryByText("Unpublished changes")).toBeNull()
  })

  it("renders Publish roadmap as a compact icon-free secondary button matching Publish latest while More keeps its leading icon (STY-249 S2, D4)", async () => {
    const user = userEvent.setup()
    const unpublished = createTestRoadmap("ndr", "National Data Resource", {
      published: false,
      canEdit: true,
      canPublish: true,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: null,
        hasUnpublishedChanges: false,
      },
    })

    const { rerender } = renderHeader(unpublished)
    const publishButton = screen.getByRole("button", {
      name: "Publish roadmap",
    })
    expect(publishButton.querySelector("svg")).toBeNull()
    expect(publishButton.className).toBe(
      cn(buttonVariants({ variant: "secondary", size: "sm" })),
    )

    // Focusable-when-disabled behaviour stays intact.
    rerender(
      headerTree(unpublished, undefined, undefined, undefined, {
        publishedState: { ...TRIGGER, available: false },
      }),
    )
    const disabledButton = screen.getByRole("button", {
      name: "Publish roadmap",
    })
    expect(disabledButton).toHaveAttribute("aria-disabled", "true")
    expect(disabledButton).not.toBeDisabled()

    // Published roadmap keeps PublishedStateIcon inside More -> Unpublish roadmap.
    const published = createTestRoadmap("nhs-wales-app", "NHS Wales App", {
      published: true,
      canEdit: true,
      canPublish: true,
      draftStatus: {
        latestSnapshotId: SNAP_1,
        publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
        hasUnpublishedChanges: false,
      },
    })
    rerender(
      headerTree(published, undefined, undefined, undefined, {
        publishedState: { ...TRIGGER, publishing: false },
      }),
    )
    await user.click(screen.getByRole("button", { name: "More" }))
    const unpublishItem = within(await screen.findByRole("menu")).getByRole(
      "menuitem",
      { name: "Unpublish roadmap" },
    )
    expect(unpublishItem.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
  })

  it("renders Publish roadmap in Welsh sentence case with no leading icon (STY-249 S2, S3)", () => {
    const unpublished = createTestRoadmap("ndr", "National Data Resource", {
      published: false,
      canEdit: true,
      canPublish: true,
    })

    renderHeader(unpublished, undefined, undefined, undefined, {
      language: "cy",
    })
    const publishButton = screen.getByRole("button", {
      name: "Cyhoeddi'r map trywydd",
    })
    expect(publishButton.querySelector("svg")).toBeNull()
    expect(publishButton.className).toBe(
      cn(buttonVariants({ variant: "secondary", size: "sm" })),
    )
  })
})
