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
import { renderWithProviders } from "@/test/render-with-providers"

import { createControlledScratchRepository } from "../editing/testing/controlled-scratch-repository"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import {
  createInMemorySnapshotsRepository,
  makeSnapshotDetail,
} from "../testing/in-memory-snapshots-repository"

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

async function renderSnapshotPage({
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

describe("STY-218 snapshot publication & unpublish page wiring", () => {
  it("gates Publish this version with WCAG 2.5.3 dated label on unpublished snapshots only and keeps history rows free of publish actions (D2, ADR-019)", async () => {
    const user = userEvent.setup()

    // 1. Authorised publisher on an earlier snapshot sees Publish this version inside framed paper.
    const earlier = await renderSnapshotPage()
    const publishButton = await main().findByRole("button", {
      name: /^Publish this version — saved on 18 November 2026/,
    })
    expect(publishButton).toHaveTextContent("Publish this version")

    // History rows carry zero publish/unpublish controls (D2).
    await user.click(main().getByRole("button", { name: "Snapshots" }))
    const historyDialog = await screen.findByRole("dialog", {
      name: "Snapshots",
    })
    const historyList = await within(historyDialog).findByRole("list", {
      name: "Snapshots",
    })
    expect(
      within(historyList).queryByRole("button", { name: /publish/i }),
    ).not.toBeInTheDocument()
    earlier.unmount()

    // 2. Already-published snapshot hides Publish this version.
    const alreadyPublished = await renderSnapshotPage({
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_V2}`,
    })
    await main().findByRole("region", { name: "Published version" })
    expect(
      main().queryByRole("button", { name: /Publish this version/i }),
    ).not.toBeInTheDocument()
    alreadyPublished.unmount()

    // 3. Viewer / unassigned lead (canPublish: false) sees zero publish controls on latest draft or earlier snapshots.
    await renderSnapshotPage({
      roadmap: makeRoadmap({ canEdit: false, canPublish: false }),
      path: `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_V3}`,
    })
    await main().findByRole("region", { name: "Latest draft" })
    expect(
      main().queryByRole("button", { name: /Publish this version/i }),
    ).not.toBeInTheDocument()
  })

  it("renders full confirmation details, zero-item + private-edits warnings together, focuses Cancel, and restores focus to trigger or banner fallback when trigger detaches (S3, S4, S6, S7, D3, D4)", async () => {
    const user = userEvent.setup()
    const emptyEarlier = makeSnapshotDetail(SNAP_V1, {
      revision: 1,
      createdAt: "2026-11-18T11:20:00Z",
      note: "Empty archival snapshot",
      items: [UNPLACED_ITEM],
    })
    const { scratchDouble, repository, snapshotsRepository } =
      await renderSnapshotPage({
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

    // All D3 + D4 details shown together (save time, author, 0 public items, note, replaced date, unchanged draft, zero-item + private-edits warnings).
    await within(dialog).findByText("Your private edits stay private")
    expect(dialog).toHaveTextContent("Carys Evans")
    expect(dialog).toHaveTextContent("0 public items")
    expect(dialog).toHaveTextContent("Empty archival snapshot")
    expect(dialog).toHaveTextContent("10 December 2026")
    expect(dialog).toHaveTextContent("The shared draft stays unchanged")
    expect(dialog).toHaveTextContent("No public items")
    expect(
      within(dialog).getByRole("button", { name: "Return to draft to save" }),
    ).toBeVisible()

    // Focus opens on Cancel and returns to the trigger on Cancel.
    const cancelButton = within(dialog).getByRole("button", { name: "Cancel" })
    expect(cancelButton).toHaveFocus()
    await user.click(cancelButton)
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
    expect(trigger).toHaveFocus()

    // Re-open, confirm, and receive already-published 409 conflict: the trigger button unmounts,
    // so pressing Done restores focus to the version banner rather than losing focus to <body>.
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

  it("announces publication once on success and wires 3R2 unreadable Choose another version while hiding Publish this version (S3, D7)", async () => {
    const user = userEvent.setup()

    // 1. 3R2 unreadable opens Snapshots panel and removes Publish this version until refresh.
    const unreadableRun = await renderSnapshotPage()
    await user.click(
      await main().findByRole("button", { name: /^Publish this version/ }),
    )
    const dialog = await screen.findByRole("dialog")
    await waitFor(() => {
      expect(unreadableRun.scratchDouble.privateChecks).toHaveLength(1)
    })
    unreadableRun.scratchDouble.privateChecks[0]?.control.resolve({
      status: "absent",
    })
    const confirmButton = within(dialog).getByRole("button", {
      name: "Publish earlier version",
    })
    await waitFor(() => {
      expect(confirmButton).toBeEnabled()
    })
    await user.click(confirmButton)
    await waitFor(() => {
      expect(unreadableRun.scratchDouble.publishSnapshots).toHaveLength(1)
    })
    unreadableRun.scratchDouble.publishSnapshots[0]?.control.resolve({
      status: "snapshot-unreadable",
    })

    const alert = await main().findByRole("alert")
    expect(alert).toHaveTextContent("This saved version can't be published")
    expect(
      main().queryByRole("button", { name: /^Publish this version/ }),
    ).not.toBeInTheDocument()
    await user.click(
      within(alert).getByRole("button", { name: "Choose another version" }),
    )
    await screen.findByRole("dialog", { name: "Snapshots" })
    unreadableRun.unmount()

    // 2. Happy-path publish announces status once.
    const happyRun = await renderSnapshotPage()
    await user.click(
      await main().findByRole("button", { name: /^Publish this version/ }),
    )
    const happyDialog = await screen.findByRole("dialog")
    await waitFor(() => {
      expect(happyRun.scratchDouble.privateChecks).toHaveLength(1)
    })
    happyRun.scratchDouble.privateChecks[0]?.control.resolve({
      status: "absent",
    })
    const happyConfirm = within(happyDialog).getByRole("button", {
      name: "Publish earlier version",
    })
    await waitFor(() => {
      expect(happyConfirm).toBeEnabled()
    })
    await user.click(happyConfirm)
    await waitFor(() => {
      expect(happyRun.scratchDouble.publishSnapshots).toHaveLength(1)
    })
    happyRun.scratchDouble.publishSnapshots[0]?.control.resolve({
      status: "published",
      roadmap: makeRoadmap({
        draftStatus: {
          latestSnapshotId: SNAP_V3,
          publication: {
            snapshotId: SNAP_V1,
            publishedAt: "2026-12-19T04:00:00Z",
          },
          hasUnpublishedChanges: true,
        },
      }),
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
    })
  })

  it("opens latest draft via 3A2 Publish latest, preserves unsaved private edits across Back to shared draft, and restores focus to Publish latest (D2)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await renderSnapshotPage({
      path: "/dhcw/roadmaps/nhs-wales-app",
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    scratchDouble.reads[0]?.control.resolve({ status: "absent" })

    // Create a live private edit so we prove draft state survives the round trip.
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

  it("wires API-mode More -> Unpublish roadmap confirmation with active-voice race warning and renders natural Welsh copy with zero scratch wording (S3, S6, S7, D5)", async () => {
    const user = userEvent.setup()

    // 1. English unpublish flow: active-voice warning, Cancel focus -> More, then confirm -> notice.
    const enRun = await renderSnapshotPage({
      path: "/dhcw/roadmaps/nhs-wales-app",
    })
    await waitFor(() => {
      expect(enRun.scratchDouble.reads).toHaveLength(1)
    })
    enRun.scratchDouble.reads[0]?.control.resolve({ status: "absent" })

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
    enRun.unmount()

    // 2. Welsh confirmation dialogs (both PublishVersionDialog and UnpublishRoadmapDialog) with zero "scratch" wording.
    const cySnapshot = await renderSnapshotPage({ language: "cy" })
    await user.click(
      await main().findByRole("button", { name: /^Cyhoeddi'r fersiwn hon/ }),
    )
    const cyDialog = await screen.findByRole("dialog", {
      name: "Cyhoeddi fersiwn gynharach?",
    })
    await waitFor(() => {
      expect(cySnapshot.scratchDouble.privateChecks).toHaveLength(1)
    })
    cySnapshot.scratchDouble.privateChecks[0]?.control.resolve({
      status: "present",
    })
    await within(cyDialog).findByText(
      "Mae eich golygiadau preifat yn aros yn breifat",
    )
    expect(cyDialog.textContent.toLowerCase()).not.toContain("scratch")
    cySnapshot.unmount()

    const cyDraft = await renderSnapshotPage({
      path: "/dhcw/roadmaps/nhs-wales-app",
      language: "cy",
    })
    await waitFor(() => {
      expect(cyDraft.scratchDouble.reads).toHaveLength(1)
    })
    cyDraft.scratchDouble.reads[0]?.control.resolve({ status: "absent" })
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
