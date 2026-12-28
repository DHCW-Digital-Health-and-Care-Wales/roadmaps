import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapSnapshotDetail } from "@/domain/roadmap/roadmap-snapshot"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { makeSnapshotDetail } from "@/domain/roadmap/testing/test-snapshot"
import { renderWithProviders } from "@/test/render-with-providers"

import { createControlledScratchRepository } from "../editing/testing/controlled-scratch-repository"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { createInMemorySnapshotsRepository } from "../testing/in-memory-snapshots-repository"

const SESSION = createTestApiSession()
const SNAP_V1 = "0190f1c2-0000-7000-8000-0000000000a1"
const SNAP_V2 = "0190f1c2-0000-7000-8000-0000000000a2"
const SNAP_V3 = "0190f1c2-0000-7000-8000-0000000000a3"

const PLACED_ITEM = createTestRoadmapItem("Clinic triage", {
  id: "0190f1c2-0000-7000-8000-000000000101",
  placement: "now",
})
const UNPLACED_ITEM = createTestRoadmapItem("Backlog draft", {
  id: "0190f1c2-0000-7000-8000-000000000102",
  placement: null,
  writtenHorizon: "Soon",
})

function makeRoadmap(overrides: Partial<Roadmap> = {}): Roadmap {
  return createTestRoadmap("nhs-wales-app", "NHS Wales App", {
    published: true,
    canEdit: true,
    canPublish: true,
    itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
    draftStatus: {
      latestSnapshotId: SNAP_V3,
      publication: {
        snapshotId: SNAP_V2,
        publishedAt: "2026-12-10T10:00:00Z",
      },
      hasUnpublishedChanges: true,
    },
    ...overrides,
  })
}

const DEFAULT_SNAPSHOTS: readonly RoadmapSnapshotDetail[] = [
  makeSnapshotDetail(SNAP_V1, {
    revision: 1,
    createdAt: "2026-11-18T11:20:00Z",
    note: "November programme board sign-off",
    items: [PLACED_ITEM, UNPLACED_ITEM],
  }),
  makeSnapshotDetail(SNAP_V2, {
    revision: 2,
    createdAt: "2026-12-10T09:00:00Z",
    note: "December published version",
    isPublished: true,
    lastPublishedAt: "2026-12-10T10:00:00Z",
    items: [PLACED_ITEM],
  }),
  makeSnapshotDetail(SNAP_V3, {
    revision: 3,
    createdAt: "2026-12-14T09:35:00Z",
    note: "Latest draft with reminder wording",
    isLatestDraft: true,
    items: [PLACED_ITEM],
  }),
]

async function renderRoadmapPage({
  roadmap = makeRoadmap(),
  path = `/dhcw/roadmaps/${roadmap.id}/snapshots/${SNAP_V1}`,
  snapshots = DEFAULT_SNAPSHOTS,
  language = "en",
}: {
  roadmap?: Roadmap
  path?: string
  snapshots?: readonly RoadmapSnapshotDetail[]
  language?: "en" | "cy"
} = {}) {
  const scratchDouble = createControlledScratchRepository(5)
  const repository = createInMemoryRoadmapRepository([roadmap], {
    [roadmap.id]: [PLACED_ITEM],
  })
  const snapshotsRepository = createInMemorySnapshotsRepository({ snapshots })
  const rendered = await renderWithProviders({
    path,
    language,
    authMode: "api",
    authState: apiConnected(SESSION),
    repository,
    scratchRepositoryFor: () => scratchDouble.repository,
    snapshotsRepositoryFor: () => snapshotsRepository,
  })
  return { ...rendered, scratchDouble, repository, snapshotsRepository }
}

function main() {
  return within(screen.getByRole("main"))
}

function expectOutsidePinnedHeader(element: Element) {
  const header = screen
    .getByRole("main")
    .querySelector('[data-slot="snapshot-sticky-header"]')
  expect(header).not.toBeNull()
  expect(header?.contains(element)).toBe(false)
}

describe("STY-218 snapshot publication & unpublish page wiring", () => {
  it("renders Publish this version with WCAG 2.5.3 dated label on an unpublished snapshot and keeps history rows free of publish actions (D2)", async () => {
    const user = userEvent.setup()
    await renderRoadmapPage()

    const publishButton = await main().findByRole("button", {
      name: /^Publish this version — saved on 18 November 2026/,
    })
    expect(publishButton).toHaveTextContent("Publish this version")

    await user.click(main().getByRole("button", { name: "History" }))
    const historyDialog = await screen.findByRole("dialog", {
      name: "Version history",
    })
    const historyList = await within(historyDialog).findByRole("list", {
      name: "Saved versions",
    })
    expect(
      within(historyList).queryByRole("button", { name: /publish/i }),
    ).not.toBeInTheDocument()
  })

  it.each([
    {
      label: "an already-published snapshot",
      roadmap: makeRoadmap(),
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_V2}`,
      regionName: "Published version",
    },
    {
      label: "a member without canPublish",
      roadmap: makeRoadmap({ canEdit: false, canPublish: false }),
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_V3}`,
      regionName: "Latest draft",
    },
  ])(
    "omits Publish this version on $label (D2, ADR-019)",
    async ({ roadmap, path, regionName }) => {
      await renderRoadmapPage({ roadmap, path })
      await main().findByRole("region", { name: regionName })
      expect(
        main().queryByRole("button", { name: /Publish this version/i }),
      ).not.toBeInTheDocument()
    },
  )

  it("renders full confirmation details, zero-item + private-edits warnings together, focuses Cancel, and restores focus to trigger or banner fallback when trigger detaches (S3, S4, S6, S7, D3, D4)", async () => {
    const user = userEvent.setup()
    const emptyEarlier = makeSnapshotDetail(SNAP_V1, {
      revision: 1,
      createdAt: "2026-11-18T11:20:00Z",
      note: "Empty archival snapshot",
      items: [UNPLACED_ITEM],
    })
    const { scratchDouble, repository, snapshotsRepository } =
      await renderRoadmapPage({
        snapshots: [emptyEarlier, ...DEFAULT_SNAPSHOTS.slice(1)],
      })

    const trigger = await main().findByRole("button", {
      name: /^Publish this version/,
    })
    await user.click(trigger)

    const dialog = await screen.findByRole("dialog", {
      name: "Publish an earlier version?",
    })
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(1)
    })
    scratchDouble.privateChecks[0]?.control.resolve({ status: "present" })

    await within(dialog).findByText("Your private edits stay private")
    expect(dialog).toHaveTextContent(
      "Publishing uses this saved version and won't include your private edits.",
    )
    expect(dialog).toHaveTextContent("Carys Evans")
    expect(dialog).toHaveTextContent("0 public items")
    expect(dialog).toHaveTextContent("Empty archival snapshot")
    expect(dialog).toHaveTextContent("10 December 2026")
    expect(dialog).toHaveTextContent("The shared draft stays unchanged")
    expect(dialog).toHaveTextContent("No public items")
    expect(
      within(dialog).getByRole("button", { name: "Return to draft to save" }),
    ).toBeVisible()

    const cancelButton = within(dialog).getByRole("button", { name: "Cancel" })
    expect(cancelButton).toHaveFocus()
    await user.click(cancelButton)
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(trigger).toHaveFocus()

    // Already-published 409 conflict: status alert announces calmly, trigger unmounts, and
    // Done restores focus to the version banner rather than losing focus to <body>.
    await user.click(trigger)
    const reopened = await screen.findByRole("dialog", {
      name: "Publish an earlier version?",
    })
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(2)
    })
    scratchDouble.privateChecks[1]?.control.resolve({ status: "absent" })
    const confirmButton = within(reopened).getByRole("button", {
      name: "Publish earlier version",
    })
    await waitFor(() => {
      expect(confirmButton).toBeEnabled()
    })
    await user.click(confirmButton)
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(1)
    })
    const alreadyPublishedRoadmap = makeRoadmap({
      draftStatus: {
        latestSnapshotId: SNAP_V3,
        publication: {
          snapshotId: SNAP_V1,
          publishedAt: "2026-12-16T10:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    })
    vi.spyOn(repository, "listRoadmaps").mockResolvedValue([
      alreadyPublishedRoadmap,
    ])
    vi.spyOn(snapshotsRepository, "getSnapshot").mockResolvedValue({
      status: "loaded",
      snapshot: {
        ...emptyEarlier,
        isPublished: true,
        lastPublishedAt: "2026-12-16T10:00:00Z",
      },
    })
    scratchDouble.publishSnapshots[0]?.control.resolve({
      status: "changed",
      roadmap: alreadyPublishedRoadmap,
    })

    const doneButton = await within(reopened).findByRole("button", {
      name: "Done",
    })
    expect(within(reopened).getByRole("status")).toHaveTextContent(
      "This version is already published",
    )
    expect(
      main().queryByRole("button", { name: /Publish this version/i }),
    ).not.toBeInTheDocument()
    await user.click(doneButton)
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    const banner = main().getByRole("region", { name: "Published version" })
    expect(banner.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
  })

  it("wires 3R2 unreadable Choose another version to open Version history and hides Publish this version (D7)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await renderRoadmapPage()

    await user.click(
      await main().findByRole("button", { name: /^Publish this version/ }),
    )
    const dialog = await screen.findByRole("dialog")
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(1)
    })
    scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    const confirmButton = within(dialog).getByRole("button", {
      name: "Publish earlier version",
    })
    await waitFor(() => {
      expect(confirmButton).toBeEnabled()
    })
    await user.click(confirmButton)
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(1)
    })
    scratchDouble.publishSnapshots[0]?.control.resolve({
      status: "snapshot-unreadable",
    })

    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent("This saved version can't be published")
    expect(alert).toHaveTextContent(
      "This saved version couldn't be read to publish. Choose another version from History.",
    )
    expectOutsidePinnedHeader(alert)
    expect(
      main().queryByRole("button", { name: /^Publish this version/ }),
    ).not.toBeInTheDocument()
    await user.click(
      within(alert).getByRole("button", { name: "Choose another version" }),
    )
    await screen.findByRole("dialog", { name: "Version history" })
  })

  it("announces publication once on success (S3, S6)", async () => {
    const user = userEvent.setup()
    const { scratchDouble, repository } = await renderRoadmapPage()

    await user.click(
      await main().findByRole("button", { name: /^Publish this version/ }),
    )
    const dialog = await screen.findByRole("dialog")
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(1)
    })
    scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    const confirmButton = within(dialog).getByRole("button", {
      name: "Publish earlier version",
    })
    await waitFor(() => {
      expect(confirmButton).toBeEnabled()
    })
    await user.click(confirmButton)
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(1)
    })
    const publishedRoadmap = makeRoadmap({
      draftStatus: {
        latestSnapshotId: SNAP_V3,
        publication: {
          snapshotId: SNAP_V1,
          publishedAt: "2026-12-19T04:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    })
    vi.spyOn(repository, "listRoadmaps").mockResolvedValue([publishedRoadmap])
    scratchDouble.publishSnapshots[0]?.control.resolve({
      status: "published",
      roadmap: publishedRoadmap,
      replayed: false,
    })

    await waitFor(() => {
      const notices = main()
        .getAllByRole("status")
        .filter((el) =>
          el.textContent.includes(
            "The public site shows it after its next update.",
          ),
        )
      expect(notices).toHaveLength(1)
      if (!notices[0]) throw new Error("Missing publish notice")
      expectOutsidePinnedHeader(notices[0])
    })
  })

  it("opens latest draft via 3A2 Publish latest, preserves unsaved private edits across Back to shared draft, and restores focus to Publish latest (D2)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await renderRoadmapPage({
      path: "/dhcw/roadmaps/nhs-wales-app",
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    scratchDouble.reads[0]?.control.resolve({ status: "absent" })

    await user.click(await main().findByRole("button", { name: "Add an item" }))
    const addDialog = await screen.findByRole("dialog", { name: "Add an item" })
    await user.type(
      within(addDialog).getByLabelText("Title"),
      "Held private draft item",
    )
    await user.selectOptions(
      within(addDialog).getByLabelText("Horizon or section"),
      "now",
    )
    await user.click(
      within(addDialog).getByRole("button", { name: "Add item" }),
    )
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    scratchDouble.writes[0]?.control.resolve({
      status: "written",
      version: "v-1",
      updatedAt: Date.parse("2026-12-19T04:00:00Z"),
      pendingTags: [],
      resolvedTags: [],
    })

    const publishLatest = main().getByRole("link", { name: "Publish latest" })
    await user.click(publishLatest)
    await main().findByRole("region", { name: "Latest draft" })
    await main().findByRole("button", { name: /^Publish this version/ })

    await user.click(main().getByRole("link", { name: "Back to shared draft" }))
    await waitFor(() => {
      expect(
        main().getByRole("heading", {
          level: 3,
          name: "Held private draft item",
        }),
      ).toBeVisible()
    })
    expect(main().getByRole("link", { name: "Publish latest" })).toHaveFocus()
  })

  it("wires API-mode More -> Unpublish roadmap confirmation with active-voice race warning and Cancel focus return (S3, S7, D5)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await renderRoadmapPage({
      path: "/dhcw/roadmaps/nhs-wales-app",
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    scratchDouble.reads[0]?.control.resolve({ status: "absent" })

    const moreButton = await main().findByRole("button", { name: "More" })
    await user.click(moreButton)
    await user.click(
      await screen.findByRole("menuitem", { name: "Unpublish roadmap" }),
    )
    const unpublishDialog = await screen.findByRole("dialog", {
      name: "Unpublish NHS Wales App?",
    })
    expect(unpublishDialog).toHaveTextContent(
      "Unpublishing removes whichever version is published when your request arrives, even if another lead has just published a different version.",
    )
    const cancelBtn = within(unpublishDialog).getByRole("button", {
      name: "Cancel",
    })
    expect(cancelBtn).toHaveFocus()
    await user.click(cancelBtn)
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(moreButton).toHaveFocus()
  })

  it("renders natural Welsh PublishVersionDialog copy with zero scratch wording (S6)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await renderRoadmapPage({ language: "cy" })

    await user.click(
      await main().findByRole("button", { name: /^Cyhoeddi'r fersiwn hon/ }),
    )
    const cyDialog = await screen.findByRole("dialog", {
      name: "Cyhoeddi fersiwn gynharach?",
    })
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(1)
    })
    scratchDouble.privateChecks[0]?.control.resolve({ status: "present" })
    await within(cyDialog).findByText(
      "Mae eich golygiadau preifat yn aros yn breifat",
    )
    expect(cyDialog.textContent.toLowerCase()).not.toContain("scratch")
  })

  it("renders natural Welsh UnpublishRoadmapDialog copy with active-voice race warning and zero scratch wording (S6, S7)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await renderRoadmapPage({
      path: "/dhcw/roadmaps/nhs-wales-app",
      language: "cy",
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    scratchDouble.reads[0]?.control.resolve({ status: "absent" })

    await user.click(await main().findByRole("button", { name: "Mwy" }))
    await user.click(
      await screen.findByRole("menuitem", {
        name: "Dad-gyhoeddi'r map trywydd",
      }),
    )
    const cyUnpublish = await screen.findByRole("dialog", {
      name: "Dad-gyhoeddi NHS Wales App?",
    })
    expect(cyUnpublish).toHaveTextContent(
      "Mae dad-gyhoeddi yn tynnu pa bynnag fersiwn sydd wedi'i chyhoeddi pan gyrhaedda eich cais",
    )
    expect(cyUnpublish.textContent.toLowerCase()).not.toContain("scratch")
  })
})
