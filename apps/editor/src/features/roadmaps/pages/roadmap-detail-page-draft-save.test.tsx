import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import { AppError } from "@/lib/errors"
import { renderWithProviders } from "@/test/render-with-providers"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import {
  createInMemorySnapshotsRepository,
  makeSnapshotDetail,
} from "../testing/in-memory-snapshots-repository"
import {
  createControlledScratchRepository,
  loaded,
  saved,
  SCRATCH_TEST_TIME_1,
  SCRATCH_TEST_VERSION_1,
  SCRATCH_TEST_VERSION_2,
  written,
} from "../editing/testing/controlled-scratch-repository"

const VERSION_1 = SCRATCH_TEST_VERSION_1
const VERSION_2 = SCRATCH_TEST_VERSION_2
const T1 = SCRATCH_TEST_TIME_1
const SNAP_PUBLISHED = "0190f1c2-0000-7000-8000-0000000000s1"
const SNAP_SAVED = "0190f1c2-0000-7000-8000-0000000000s2"
const SNAP_NEWER = "0190f1c2-0000-7000-8000-0000000000s3"

const ITEM_ID = "0190f1c2-0000-7000-8000-0000000000a1"
const ITEM = createTestRoadmapItem("Book GP appointments", {
  id: ITEM_ID,
  placement: "now",
  phase: { en: "Beta", cy: "" },
})

const PUBLISHED_ROADMAP = createTestRoadmap("producta", "NHS Wales App", {
  itemsLocation: "0190f1c2-0000-7000-8000-000000000010",
  published: true,
  canEdit: true,
  canPublish: true,
  draftStatus: {
    latestSnapshotId: SNAP_PUBLISHED,
    publication: {
      snapshotId: SNAP_PUBLISHED,
      publishedAt: "2026-12-10T09:00:00Z",
    },
    hasUnpublishedChanges: false,
  },
})

const UNPUBLISHED_ROADMAP = createTestRoadmap(
  "productb",
  "National Data Resource",
  {
    itemsLocation: "0190f1c2-0000-7000-8000-000000000020",
    published: false,
    canEdit: true,
    canPublish: true,
    draftStatus: {
      latestSnapshotId: SNAP_PUBLISHED,
      publication: null,
      hasUnpublishedChanges: true,
    },
  },
)

async function findMain() {
  return within(await screen.findByRole("main"))
}

async function findSavedNotice(): Promise<HTMLElement> {
  const savedHeading = await (
    await findMain()
  ).findByText("Saved to shared draft")
  const notice = savedHeading.closest<HTMLElement>("[role='status']")
  if (!notice) throw new Error("Expected post-save status notice")
  return notice
}

function main() {
  return within(screen.getByRole("main"))
}

function makeDraftSnapshotsRepository(
  roadmap: Roadmap,
  items: readonly (typeof ITEM)[],
) {
  return createInMemorySnapshotsRepository({
    snapshots: [],
    getSnapshot: (snapshotId) => ({
      status: "loaded",
      snapshot: makeSnapshotDetail(snapshotId, {
        revision: snapshotId === SNAP_SAVED ? 2 : 1,
        createdAt: "2026-12-10T11:30:00Z",
        note: "Saved draft version",
        isPublished:
          roadmap.draftStatus?.publication?.snapshotId === snapshotId,
        isLatestDraft: roadmap.draftStatus?.latestSnapshotId === snapshotId,
        lastPublishedAt:
          roadmap.draftStatus?.publication?.snapshotId === snapshotId
            ? roadmap.draftStatus.publication.publishedAt
            : null,
        roadmap: {
          id: roadmap.id,
          shortName: roadmap.title.en,
          title: roadmap.title,
          statusLabel: roadmap.statusLabel,
          productLead: roadmap.productLead,
          lastUpdated: roadmap.lastUpdated,
          vision: roadmap.vision,
          serviceDescription: roadmap.serviceDescription,
          family: roadmap.family,
          familyId: roadmap.familyId,
          colour: roadmap.colour,
          category: roadmap.category,
          categoryId: roadmap.categoryId,
        },
        items,
      }),
    }),
  })
}

async function openDraftRoadmap({
  roadmap = PUBLISHED_ROADMAP,
  items = [ITEM],
  language = "en",
}: {
  roadmap?: Roadmap
  items?: readonly (typeof ITEM)[]
  language?: "en" | "cy"
} = {}) {
  const scratchDouble = createControlledScratchRepository()
  const snapshotsRepository = makeDraftSnapshotsRepository(roadmap, items)
  const repository = createInMemoryRoadmapRepository([roadmap], {
    [roadmap.id]: [...items],
  })
  const rendered = await renderWithProviders({
    path: `/dhcw/roadmaps/${roadmap.id}`,
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
    repository,
    scratchRepositoryFor: () => scratchDouble.repository,
    snapshotsRepositoryFor: () => snapshotsRepository,
    language,
  })
  if (roadmap.canEdit) {
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    act(() => {
      scratchDouble.reads[0]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(
        main().getByRole("button", {
          name: language === "cy" ? "Ychwanegu eitem" : "Add an item",
        }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })
  } else {
    await main().findByRole("heading", { level: 1, name: roadmap.title.en })
  }
  return { ...rendered, scratchDouble, repository }
}

async function editItemTitleAndSync(
  user: ReturnType<typeof userEvent.setup>,
  scratchDouble: ReturnType<typeof createControlledScratchRepository>,
  nextTitle: string,
  version = VERSION_1,
) {
  const priorWrites = scratchDouble.writes.length
  await user.click(
    main().getByRole("button", { name: "Edit Book GP appointments" }),
  )
  const dialog = await screen.findByRole("dialog", { name: "Edit this item" })
  const titleField = within(dialog).getByLabelText("Title")
  await user.clear(titleField)
  await user.type(titleField, nextTitle)
  await user.click(within(dialog).getByRole("button", { name: "Done" }))
  await waitFor(() => {
    expect(scratchDouble.writes).toHaveLength(priorWrites + 1)
  })
  act(() => {
    scratchDouble.writes[priorWrites]?.control.resolve(written(version, T1))
  })
  await waitFor(() => {
    expect(
      main().getByText(/Saved privately · \d{2}:\d{2}/),
    ).toBeInTheDocument()
  })
}

describe("STY-187 API-mode Save to shared draft, conflict review and standalone publishing", () => {
  it("opens 2A1 SaveDraftDialog and preserves note & tick across Cancel and conflict review (2B3 -> 2C3 -> 2A1) until save succeeds (S1, S2, D10)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openDraftRoadmap()

    await editItemTitleAndSync(user, scratchDouble, "Book GP appointments fast")

    // Open SaveDraftDialog (2A1), enter note + tick Mark as updated today, then Cancel:
    // both stay in memory (D10).
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    const noteField = within(dialog).getByLabelText(
      "Note for version history (optional)",
    )
    await user.type(noteField, "Aligned wording for board review")
    const markUpdated = within(dialog).getByRole("checkbox", {
      name: "Mark as updated today",
    })
    await user.click(markUpdated)
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Save to shared draft?" }),
      ).not.toBeInTheDocument()
    })

    // Reopen 2A1: note and Mark as updated today are preserved!
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const reopened = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(reopened).getByLabelText("Note for version history (optional)"),
    ).toHaveValue("Aligned wording for board review")
    expect(
      within(reopened).getByRole("checkbox", { name: "Mark as updated today" }),
    ).toBeChecked()

    // Submit -> triggers transient PUT for lastUpdated (never carrying note!) then POST .../save -> 409 conflict.
    await user.click(
      within(reopened).getByRole("button", { name: "Save to shared draft" }),
    )
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })
    expect(JSON.stringify(scratchDouble.writes[1]?.input)).not.toContain(
      "Aligned wording for board review",
    )
    act(() => {
      scratchDouble.writes[1]?.control.resolve(written(VERSION_2, T1 + 1000))
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    expect(scratchDouble.draftSaves[0]?.input.note).toBe(
      "Aligned wording for board review",
    )

    act(() => {
      scratchDouble.draftSaves[0]?.control.resolve({
        status: "refused",
        conflicts: [
          {
            subject: "item",
            item: {
              item: ITEM,
              position: 0,
              fields: {
                title: {
                  base: "Book GP appointments",
                  value: "Book GP appointments fast",
                },
              },
            },
            field: "title",
            base: "Book GP appointments",
            pending: "Book GP appointments fast",
            current: "Book GP appointments online",
          },
        ],
        missingItems: [],
      })
    })

    // 2B3 foot warning notice holds Save until resolved in 2C3 ConflictReviewDialog.
    const conflictAlert = await (await findMain()).findByRole("alert")
    expect(conflictAlert).toHaveTextContent(
      "Someone else saved changes to the shared draft",
    )
    expect(conflictAlert).toHaveTextContent(
      "Nothing was saved to the shared draft.",
    )
    expect(
      main().getByRole("button", { name: "Save to shared draft" }),
    ).toHaveAttribute("aria-disabled", "true")

    await user.click(
      within(conflictAlert).getByRole("button", { name: "Review the changes" }),
    )
    const reviewDialog = await screen.findByRole("dialog", {
      name: "Someone else saved changes to the shared draft",
    })
    expect(reviewDialog).toHaveTextContent("Your private edit")
    expect(reviewDialog).toHaveTextContent("Shared draft")
    await user.click(
      within(reviewDialog).getByRole("button", { name: /^Keep mine/ }),
    )
    // Decide -> Save to shared draft from 2C3 reopens 2A1 pre-filled with preserved note & tick!
    const saveFromReview = await within(reviewDialog).findByRole("button", {
      name: "Save to shared draft",
    })
    await user.click(saveFromReview)

    const afterReview = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(afterReview).getByLabelText("Note for version history (optional)"),
    ).toHaveValue("Aligned wording for board review")
    expect(
      within(afterReview).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).toBeChecked()

    // Confirm final Save -> Keep mine rebased edit syncs (writes[2]), then transient lastUpdated syncs (writes[3]), then POST .../save succeeds!
    await user.click(
      within(afterReview).getByRole("button", { name: "Save to shared draft" }),
    )
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(3)
    })
    act(() => {
      scratchDouble.writes[2]?.control.resolve(
        written("0190f1c2-0000-7000-8000-0000000000b3", T1 + 2000),
      )
    })
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(4)
    })
    act(() => {
      scratchDouble.writes[3]?.control.resolve(
        written("0190f1c2-0000-7000-8000-0000000000b4", T1 + 3000),
      )
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(2)
    })
    const savedRoadmap: Roadmap = {
      ...PUBLISHED_ROADMAP,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_PUBLISHED,
          publishedAt: "2026-12-10T09:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }
    act(() => {
      scratchDouble.draftSaves[1]?.control.resolve(saved(savedRoadmap))
    })

    const notice = await findSavedNotice()
    expect(notice).toHaveTextContent("Saved to shared draft")
    expect(
      within(notice).getByRole("button", { name: "Publish now…" }),
    ).toBeVisible()
    expect(document.body.textContent).not.toMatch(/\bscratch\b/i)

    // Starting a new private edit clears 2C2 AND confirms note/tick were cleared!
    await editItemTitleAndSync(
      user,
      scratchDouble,
      "Book GP appointments quickly",
      "0190f1c2-0000-7000-8000-0000000000b4",
    )
    expect(
      main().queryByRole("button", { name: "Publish now…" }),
    ).not.toBeInTheDocument()

    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const freshDialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(freshDialog).getByLabelText("Note for version history (optional)"),
    ).toHaveValue("")
    expect(
      within(freshDialog).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).not.toBeChecked()
  })

  it("omits Publish now… without canPublish (S6, D9)", async () => {
    const user = userEvent.setup()
    const nonPublisher: Roadmap = { ...PUBLISHED_ROADMAP, canPublish: false }
    const { scratchDouble } = await openDraftRoadmap({ roadmap: nonPublisher })

    await editItemTitleAndSync(user, scratchDouble, "Non-publisher edit")
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    await user.click(
      within(dialog).getByRole("button", { name: "Save to shared draft" }),
    )
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    act(() => {
      scratchDouble.draftSaves[0]?.control.resolve(
        saved({
          ...nonPublisher,
          draftStatus: {
            latestSnapshotId: SNAP_SAVED,
            publication: {
              snapshotId: SNAP_PUBLISHED,
              publishedAt: "2026-12-10T09:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
        }),
      )
    })

    const notice = await findSavedNotice()
    expect(notice).toHaveTextContent("Saved to shared draft")
    expect(
      within(notice).queryByRole("button", { name: "Publish now…" }),
    ).not.toBeInTheDocument()
  })

  it("opens PublishSnapshotDialog from 2C2 Publish now…, discloses co-lead changes and moved-ahead draft, and handles 409 publication conflict (S6, D8, D9)", async () => {
    const user = userEvent.setup()
    const { scratchDouble, queryClient } = await openDraftRoadmap()

    await editItemTitleAndSync(user, scratchDouble, "Saved draft v2")
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const saveDialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    await user.click(
      within(saveDialog).getByRole("button", { name: "Save to shared draft" }),
    )
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    const savedV2: Roadmap = {
      ...PUBLISHED_ROADMAP,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_PUBLISHED,
          publishedAt: "2026-12-10T09:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }
    act(() => {
      scratchDouble.draftSaves[0]?.control.resolve(saved(savedV2))
    })

    const postSave = await findSavedNotice()
    const publishNowButton = within(postSave).getByRole("button", {
      name: "Publish now…",
    })

    // Co-lead saves SNAP_NEWER in the background before the user clicks Publish now…
    act(() => {
      queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [
        {
          ...savedV2,
          draftStatus: {
            latestSnapshotId: SNAP_NEWER,
            publication: {
              snapshotId: SNAP_PUBLISHED,
              publishedAt: "2026-12-10T09:00:00Z",
            },
            hasUnpublishedChanges: true,
          },
        },
      ])
    })

    await user.click(publishNowButton)
    const publishDialog = await screen.findByRole("alertdialog", {
      name: "Publish NHS Wales App?",
    })
    expect(publishDialog).toHaveTextContent(
      "This publishes the shared draft at this saved version, including any changes co-leads merged or saved to it.",
    )
    expect(publishDialog).toHaveTextContent(
      "A newer version of the shared draft has been saved since then. Confirming publishes that saved version, not the newer shared draft.",
    )
    // Never offers Mark as updated today or a save note.
    expect(
      within(publishDialog).queryByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).not.toBeInTheDocument()
    expect(
      within(publishDialog).queryByLabelText(/Note for version history/i),
    ).not.toBeInTheDocument()

    await user.click(
      within(publishDialog).getByRole("button", { name: "Publish roadmap" }),
    )
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(1)
    })
    expect(scratchDouble.publishSnapshots[0]?.input).toEqual({
      snapshotId: SNAP_SAVED,
      expectedPublishedSnapshotId: SNAP_PUBLISHED,
    })

    act(() => {
      scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "changed",
        roadmap: {
          ...savedV2,
          draftStatus: {
            latestSnapshotId: SNAP_NEWER,
            publication: {
              snapshotId: SNAP_NEWER,
              publishedAt: "2026-12-18T11:00:00Z",
            },
            hasUnpublishedChanges: false,
          },
        },
      })
    })

    await waitFor(() => {
      expect(
        main().getByText(
          /Someone else changed what's published for NHS Wales App\. Nothing was published\. The page has been refreshed\./,
        ),
      ).toBeVisible()
    })
  })

  it("opens the latest saved snapshot page from Publish roadmap, warns about private edits in PublishVersionDialog, and returns to the draft with no publish intent (STY-218 D2, D4, D8)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openDraftRoadmap({
      roadmap: UNPUBLISHED_ROADMAP,
      items: [ITEM],
    })

    await editItemTitleAndSync(user, scratchDouble, "Unpublished private edit")

    const publishTrigger = main().getByRole("button", {
      name: "Publish roadmap",
    })
    await user.click(publishTrigger)

    // Navigates to the latest saved snapshot page rather than opening the retired
    // notice dialog with "Save and publish instead…" (STY-218 D2, D8).
    const publishVersionTrigger = await (
      await findMain()
    ).findByRole("button", {
      name: /^Publish this version/,
    })
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()

    // Open PublishVersionDialog and verify the private-edits warning + Return to draft to save.
    await user.click(publishVersionTrigger)
    const dialog = await screen.findByRole("dialog", {
      name: "Publish National Data Resource?",
    })
    expect(dialog).toHaveTextContent("Your private edit stays private")
    expect(
      within(dialog).queryByRole("button", {
        name: "Save and publish instead…",
      }),
    ).not.toBeInTheDocument()

    // Return to draft to save carries zero publish intent: lands on the draft with edits intact
    // and no Save/Publish dialog auto-opened (STY-218 D4, D8).
    await user.click(
      within(dialog).getByRole("button", { name: "Return to draft to save" }),
    )
    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Save to shared draft" }),
      ).toHaveFocus()
    })
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(
      main().getByRole("heading", {
        level: 3,
        name: "Unpublished private edit",
      }),
    ).toBeVisible()

    // Returning via Back to shared draft restores focus to the Publish roadmap trigger (D2).
    const nextPublishTrigger = main().getByRole("button", {
      name: "Publish roadmap",
    })
    await user.click(nextPublishTrigger)
    await (
      await findMain()
    ).findByRole("button", { name: /^Publish this version/ })
    await user.click(main().getByRole("link", { name: "Back to shared draft" }))
    await waitFor(() => {
      expect(
        main().getByRole("button", { name: "Publish roadmap" }),
      ).toHaveFocus()
    })
  })

  it("shows API-mode D5 secondary dialog copy in ItemDialog and RemovalDialog, and Welsh copy with zero scratch wording (S5, D5)", async () => {
    const user = userEvent.setup()
    const enRendered = await openDraftRoadmap()

    await user.click(main().getByRole("button", { name: "Add an item" }))
    const addDialog = await screen.findByRole("dialog", { name: "Add an item" })
    expect(addDialog).toHaveTextContent(
      "It stays private until you save to the shared draft.",
    )
    await user.click(within(addDialog).getByRole("button", { name: "Cancel" }))

    await user.click(
      main().getByRole("button", { name: "Remove Book GP appointments" }),
    )
    const removeDialog = await screen.findByRole("dialog", {
      name: "Remove “Book GP appointments”?",
    })
    expect(removeDialog).toHaveTextContent(
      "It leaves the shared draft when you save.",
    )
    const buttonNames = within(removeDialog)
      .getAllByRole("button")
      .map((b) => b.textContent)
    expect(buttonNames.indexOf("Move to Not doing")).toBeGreaterThanOrEqual(0)
    expect(buttonNames.indexOf("Move to Not doing")).toBeLessThan(
      buttonNames.indexOf("Remove"),
    )
    await user.click(
      within(removeDialog).getByRole("button", { name: "Cancel" }),
    )
    enRendered.unmount()

    // Verify Welsh (cy) D5 copy has zero "scratch" wording.
    const { scratchDouble: cyScratch } = await openDraftRoadmap({
      roadmap: UNPUBLISHED_ROADMAP,
      language: "cy",
    })
    await user.click(main().getByRole("button", { name: "Ychwanegu eitem" }))
    const cyAdd = await screen.findByRole("dialog", { name: "Ychwanegu eitem" })
    expect(cyAdd).toHaveTextContent(
      "Bydd yn aros yn breifat nes i chi gadw i'r drafft a rennir.",
    )
    expect(document.body.textContent).not.toMatch(/\bscratch\b/i)
    expect(cyScratch.writes).toHaveLength(0)
  })

  it("clears 2C2 Publish now… as soon as live cache shows the saved snapshot is already published (S6, D9)", async () => {
    const user = userEvent.setup()
    const { scratchDouble, queryClient } = await openDraftRoadmap()

    await editItemTitleAndSync(user, scratchDouble, "Dwell check edit")
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    await user.click(
      within(dialog).getByRole("button", { name: "Save to shared draft" }),
    )
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })

    const savedV2: Roadmap = {
      ...PUBLISHED_ROADMAP,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_PUBLISHED,
          publishedAt: "2026-12-10T09:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }
    act(() => {
      scratchDouble.draftSaves[0]?.control.resolve(saved(savedV2))
    })

    const notice = await findSavedNotice()
    expect(
      within(notice).getByRole("button", { name: "Publish now…" }),
    ).toBeVisible()

    // Live cache update showing SNAP_SAVED is now published clears 2C2 immediately.
    act(() => {
      queryClient.setQueryData(roadmapKeysFor("dhcw").list(), [
        {
          ...savedV2,
          draftStatus: {
            latestSnapshotId: SNAP_SAVED,
            publication: {
              snapshotId: SNAP_SAVED,
              publishedAt: "2026-12-18T11:30:00Z",
            },
            hasUnpublishedChanges: false,
          },
        },
      ])
    })
    await waitFor(() => {
      expect(
        main().queryByRole("button", { name: "Publish now…" }),
      ).not.toBeInTheDocument()
      expect(
        main().queryByText("Saved to shared draft"),
      ).not.toBeInTheDocument()
    })
  })

  it("keeps note and date tick across not-listed and failure, and clears both on unconfirmed post-Refresh landing, confirmed Discard, and person-mismatch let-go (D10)", async () => {
    const user = userEvent.setup()
    const { scratchDouble, heldState } = await openDraftRoadmap()

    await editItemTitleAndSync(user, scratchDouble, "Preserved note edit")
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    await user.type(
      within(dialog).getByLabelText("Note for version history (optional)"),
      "Note surviving failure",
    )
    await user.click(
      within(dialog).getByRole("checkbox", { name: "Mark as updated today" }),
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Save to shared draft" }),
    )
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })
    act(() => {
      scratchDouble.writes[1]?.control.resolve(written(VERSION_2, T1 + 1000))
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    // 1. not-listed refusal keeps note and Mark as updated today.
    act(() => {
      scratchDouble.draftSaves[0]?.control.resolve({
        status: "not-listed",
        unlisted: {
          fields: [],
          tags: [{ en: "Retired tag", cy: "" }],
          organisationIds: [],
        },
      })
    })
    await (await findMain()).findByRole("alert")
    // After not-listed, the controller strips transient lastUpdated from server scratch.
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(3)
    })
    act(() => {
      scratchDouble.writes[2]?.control.resolve(
        written("0190f1c2-0000-7000-8000-0000000000b3", T1 + 1250),
      )
    })
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const afterNotListed = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(afterNotListed).getByLabelText(
        "Note for version history (optional)",
      ),
    ).toHaveValue("Note surviving failure")
    expect(
      within(afterNotListed).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).toBeChecked()

    // 2. Network failure keeps note and Mark as updated today.
    await user.click(
      within(afterNotListed).getByRole("button", {
        name: "Save to shared draft",
      }),
    )
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(4)
    })
    act(() => {
      scratchDouble.writes[3]?.control.resolve(
        written("0190f1c2-0000-7000-8000-0000000000b4", T1 + 1500),
      )
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(2)
    })
    act(() => {
      scratchDouble.draftSaves[1]?.control.reject(new AppError("network"))
    })
    await (await findMain()).findByRole("alert")
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const afterFail = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(afterFail).getByLabelText("Note for version history (optional)"),
    ).toHaveValue("Note surviving failure")
    expect(
      within(afterFail).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).toBeChecked()

    // 3. Unconfirmed save -> uncertain-save GET check sees V4 intact -> POST .../save -> WriteHold with "draft" title -> post-Refresh GET absent clears note & tick!
    await user.click(
      within(afterFail).getByRole("button", { name: "Save to shared draft" }),
    )
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    act(() => {
      scratchDouble.reads[1]?.control.resolve(
        loaded({
          version: "0190f1c2-0000-7000-8000-0000000000b4",
          updatedAt: T1 + 1500,
          changes: {
            ...NO_CHANGES,
            items: [
              {
                item: ITEM,
                position: 0,
                fields: {
                  title: {
                    base: "Book GP appointments",
                    value: "Preserved note edit",
                  },
                },
              },
            ],
          },
        }),
      )
    })
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(5)
    })
    act(() => {
      scratchDouble.writes[4]?.control.resolve(
        written("0190f1c2-0000-7000-8000-0000000000b5", T1 + 2000),
      )
    })
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(6)
    })
    act(() => {
      scratchDouble.writes[5]?.control.resolve(
        written("0190f1c2-0000-7000-8000-0000000000b6", T1 + 2500),
      )
    })
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(3)
    })
    act(() => {
      scratchDouble.draftSaves[2]?.control.resolve({ status: "unconfirmed" })
    })
    await waitFor(() => {
      expect(heldState.writeHold.getSnapshot()?.request).toMatchObject({
        write: "draft",
        landed: false,
      })
    })
    // Release WriteHold (Refresh succeeded) -> recheckUnconfirmedSave reads GET .../scratch -> absent.
    act(() => {
      heldState.writeHold.release(
        heldState.writeHold.getSnapshot()?.writes ?? 0,
      )
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(3)
    })
    act(() => {
      scratchDouble.reads[2]?.control.resolve({ status: "absent" })
    })
    await waitFor(() => {
      expect(
        main().queryByRole("button", { name: "Save to shared draft" }),
      ).not.toBeInTheDocument()
    })

    // Next edit opens 2A1 with empty note & unticked Mark as updated today.
    await editItemTitleAndSync(
      user,
      scratchDouble,
      "Edit after unconfirmed save",
      "0190f1c2-0000-7000-8000-0000000000b6",
    )
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const freshAfterUnconfirmed = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(freshAfterUnconfirmed).getByLabelText(
        "Note for version history (optional)",
      ),
    ).toHaveValue("")
    expect(
      within(freshAfterUnconfirmed).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).not.toBeChecked()

    // 4. Confirmed Discard clears note and Mark as updated today.
    await user.type(
      within(freshAfterUnconfirmed).getByLabelText(
        "Note for version history (optional)",
      ),
      "Note cleared by Discard",
    )
    await user.click(
      within(freshAfterUnconfirmed).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    )
    await user.click(
      within(freshAfterUnconfirmed).getByRole("button", { name: "Cancel" }),
    )
    await user.click(
      main().getByRole("button", { name: "Discard private edits" }),
    )
    const discardDialog = await screen.findByRole("alertdialog", {
      name: "Discard your private edits?",
    })
    await user.click(
      within(discardDialog).getByRole("button", {
        name: "Discard private edits",
      }),
    )
    await waitFor(() => {
      expect(scratchDouble.discards).toHaveLength(1)
    })
    act(() => {
      scratchDouble.discards[0]?.control.resolve({ status: "discarded" })
    })
    await waitFor(() => {
      expect(
        main().queryByRole("button", { name: "Save to shared draft" }),
      ).not.toBeInTheDocument()
    })

    await editItemTitleAndSync(
      user,
      scratchDouble,
      "Edit after Discard",
      "0190f1c2-0000-7000-8000-0000000000b7",
    )
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const afterDiscard = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(afterDiscard).getByLabelText(
        "Note for version history (optional)",
      ),
    ).toHaveValue("")
    expect(
      within(afterDiscard).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).not.toBeChecked()

    // 5. HeldState.discard("person-mismatch") clears note & tick immediately so no note crosses a session.
    await user.type(
      within(afterDiscard).getByLabelText(
        "Note for version history (optional)",
      ),
      "Private note before person-mismatch",
    )
    await user.click(
      within(afterDiscard).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    )
    await user.click(
      within(afterDiscard).getByRole("button", { name: "Cancel" }),
    )
    act(() => {
      heldState.discard("person-mismatch")
    })
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(4)
    })
    act(() => {
      scratchDouble.reads[3]?.control.resolve({ status: "absent" })
    })
    await editItemTitleAndSync(
      user,
      scratchDouble,
      "Person B edit",
      "0190f1c2-0000-7000-8000-0000000000b8",
    )
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const afterLetGo = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(afterLetGo).getByLabelText("Note for version history (optional)"),
    ).toHaveValue("")
    expect(
      within(afterLetGo).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).not.toBeChecked()
  })

  it("updates the 3A header status cue immediately across publish, save to shared draft, Publish now… and unpublish (STY-228 S2)", async () => {
    const user = userEvent.setup()
    const { scratchDouble, repository } = await openDraftRoadmap({
      roadmap: UNPUBLISHED_ROADMAP,
    })

    // 1. Starts unpublished (3A4) with Publish roadmap button -> opens latest saved snapshot page.
    expect(main().getByText("Not published")).toBeInTheDocument()
    await user.click(main().getByRole("button", { name: "Publish roadmap" }))
    const publishVersionBtn = await (
      await findMain()
    ).findByRole("button", { name: /^Publish this version/ })
    await user.click(publishVersionBtn)
    await waitFor(() => {
      expect(scratchDouble.privateChecks).toHaveLength(1)
    })
    act(() => {
      scratchDouble.privateChecks[0]?.control.resolve({ status: "absent" })
    })
    const publishDialog = await screen.findByRole("dialog", {
      name: "Publish National Data Resource?",
    })
    await waitFor(() => {
      expect(
        within(publishDialog).getByRole("button", { name: "Publish version" }),
      ).not.toHaveAttribute("aria-disabled", "true")
    })
    await user.click(
      within(publishDialog).getByRole("button", { name: "Publish version" }),
    )
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(1)
    })

    const publishedV1: Roadmap = {
      ...UNPUBLISHED_ROADMAP,
      published: true,
      draftStatus: {
        latestSnapshotId: SNAP_PUBLISHED,
        publication: {
          snapshotId: SNAP_PUBLISHED,
          publishedAt: "2026-12-10T12:00:00Z",
        },
        hasUnpublishedChanges: false,
      },
    }
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, publishedV1)
    })
    act(() => {
      scratchDouble.publishSnapshots[0]?.control.resolve({
        status: "published",
        roadmap: publishedV1,
        replayed: false,
      })
    })

    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", {
          name: "Publish National Data Resource?",
        }),
      ).not.toBeInTheDocument()
    })
    await user.click(main().getByRole("link", { name: "Back to shared draft" }))

    // Immediately transitions to 3A1 quiet published line.
    await waitFor(() => {
      expect(screen.getByRole("main")).toHaveTextContent(
        "Published · 10 December 2026 · No unpublished draft changes.",
      )
    })
    expect(main().queryByText("Not published")).toBeNull()

    // Remounting the draft page runs a remount scratch check; resolve it before editing.
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    act(() => {
      scratchDouble.reads[1]?.control.resolve({ status: "absent" })
    })

    // 2. Edit and save to shared draft -> immediately updates to 3A2 blue strip.
    await editItemTitleAndSync(user, scratchDouble, "Draft-ahead title")
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const saveDialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    await user.click(
      within(saveDialog).getByRole("button", { name: "Save to shared draft" }),
    )
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })

    const draftAheadV2: Roadmap = {
      ...publishedV1,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_PUBLISHED,
          publishedAt: "2026-12-10T12:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, draftAheadV2)
    })
    act(() => {
      scratchDouble.draftSaves[0]?.control.resolve(saved(draftAheadV2))
    })

    await waitFor(() => {
      expect(main().getByText("Unpublished draft changes")).toBeInTheDocument()
    })
    expect(
      main().getByText(
        "You're viewing the shared draft. The public site shows the version published on 10 December 2026.",
      ),
    ).toBeInTheDocument()

    // 3. Publish via 2C2 Publish now… -> immediately returns to 3A1 with new date.
    const postSave = await findSavedNotice()
    await user.click(
      within(postSave).getByRole("button", { name: "Publish now…" }),
    )
    const publishNowDialog = await screen.findByRole("alertdialog", {
      name: "Publish National Data Resource?",
    })
    await user.click(
      within(publishNowDialog).getByRole("button", { name: "Publish roadmap" }),
    )
    await waitFor(() => {
      expect(scratchDouble.publishSnapshots).toHaveLength(2)
    })

    const republishedV2: Roadmap = {
      ...draftAheadV2,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_SAVED,
          publishedAt: "2026-12-14T12:00:00Z",
        },
        hasUnpublishedChanges: false,
      },
    }
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, republishedV2)
    })
    act(() => {
      scratchDouble.publishSnapshots[1]?.control.resolve({
        status: "published",
        roadmap: republishedV2,
        replayed: false,
      })
    })

    await waitFor(() => {
      expect(screen.getByRole("main")).toHaveTextContent(
        "Published · 14 December 2026 · No unpublished draft changes.",
      )
    })
    expect(main().queryByText("Unpublished draft changes")).toBeNull()

    // 4. Unpublish via More -> API-mode 2B5 dialog -> immediately returns to 3A4 Not published.
    await user.click(main().getByRole("button", { name: "More" }))
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Unpublish roadmap",
      }),
    )
    const unpublishDialog = await screen.findByRole("dialog", {
      name: "Unpublish National Data Resource?",
    })
    await user.click(
      within(unpublishDialog).getByRole("button", {
        name: "Unpublish roadmap",
      }),
    )
    await waitFor(() => {
      expect(scratchDouble.unpublishes).toHaveLength(1)
    })
    const unpublishedAfter: Roadmap = {
      ...republishedV2,
      published: false,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: null,
        hasUnpublishedChanges: true,
      },
    }
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, unpublishedAfter)
    })
    act(() => {
      scratchDouble.unpublishes[0]?.control.resolve({
        status: "unpublished",
        roadmap: unpublishedAfter,
        replayed: false,
      })
    })

    await waitFor(() => {
      expect(main().getByText("Not published")).toBeInTheDocument()
    })
    expect(main().queryByText(/No unpublished draft changes/)).toBeNull()
  })

  it("updates the 3A header status cue immediately from the save response while list read-back is still pending (STY-228 S2)", async () => {
    const user = userEvent.setup()
    const { scratchDouble, repository } = await openDraftRoadmap()

    expect(screen.getByRole("main")).toHaveTextContent(
      "Published · 10 December 2026 · No unpublished draft changes.",
    )

    await editItemTitleAndSync(user, scratchDouble, "Slow read-back title")
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const saveDialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    await user.click(
      within(saveDialog).getByRole("button", { name: "Save to shared draft" }),
    )
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })

    // Hold the post-save listRoadmaps refetch pending so only the save response's cache
    // patch can update the header.
    let finishListRead: (() => void) | undefined
    const listSpy = vi.spyOn(repository, "listRoadmaps").mockImplementation(
      () =>
        new Promise((resolve) => {
          finishListRead = () => {
            resolve([draftAheadV2])
          }
        }),
    )

    const draftAheadV2: Roadmap = {
      ...PUBLISHED_ROADMAP,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_PUBLISHED,
          publishedAt: "2026-12-10T12:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }
    act(() => {
      scratchDouble.draftSaves[0]?.control.resolve(saved(draftAheadV2))
    })

    // Query <main> directly because the modal SaveDraftDialog keeps it aria-hidden while
    // read-back is still in flight; the visible header behind the backdrop must already
    // reflect the saved draft status (still combined while the local overlay awaits
    // read-back settlement, then reverting to shared-draft wording once read-back lands).
    const pageMain = document.querySelector("main")
    if (!pageMain) throw new Error("Expected <main> element")
    await waitFor(() => {
      expect(
        within(pageMain).getByText("Unpublished changes"),
      ).toBeInTheDocument()
    })
    expect(
      within(pageMain).getByText(
        "You're viewing the latest shared draft and your private edits. The public site shows the version published on 10 December 2026.",
      ),
    ).toBeInTheDocument()
    expect(listSpy).toHaveBeenCalled()

    act(() => {
      finishListRead?.()
    })
    await findSavedNotice()
    await waitFor(() => {
      expect(main().getByText("Unpublished draft changes")).toBeInTheDocument()
    })
    expect(
      main().getByText(
        "You're viewing the shared draft. The public site shows the version published on 10 December 2026.",
      ),
    ).toBeInTheDocument()
    listSpy.mockRestore()
  })

  it("saves and publishes atomically from 2A1 -> 2A2 with note & tick, updates 3A1 immediately, and shows 2B4 without Publish now… (STY-217 S1, D2)", async () => {
    const user = userEvent.setup()
    const { scratchDouble, repository } = await openDraftRoadmap()

    await editItemTitleAndSync(user, scratchDouble, "Atomic published title")

    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const step1 = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    await user.type(
      within(step1).getByLabelText("Note for version history (optional)"),
      "Published for Q1 launch",
    )
    await user.click(
      within(step1).getByRole("checkbox", { name: "Mark as updated today" }),
    )
    await user.click(
      within(step1).getByRole("button", { name: "Save and publish…" }),
    )

    const step2 = await screen.findByRole("dialog", {
      name: "Save and publish NHS Wales App?",
    })
    expect(
      within(step2).getByRole("heading", {
        name: "Save and publish NHS Wales App?",
      }),
    ).toHaveFocus()
    expect(
      within(step2).getByRole("button", { name: "Back" }),
    ).toBeInTheDocument()

    await user.click(
      within(step2).getByRole("button", { name: "Save and publish" }),
    )
    // Transient lastUpdated triggers a PUT before POST .../save-and-publish.
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })
    act(() => {
      scratchDouble.writes[1]?.control.resolve(
        written(SCRATCH_TEST_VERSION_2, SCRATCH_TEST_TIME_1 + 1000),
      )
    })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })
    expect(scratchDouble.draftSaves).toHaveLength(0)
    expect(scratchDouble.saveAndPublishes[0]?.input).toMatchObject({
      scratchVersion: SCRATCH_TEST_VERSION_2,
      note: "Published for Q1 launch",
    })

    const publishedV2: Roadmap = {
      ...PUBLISHED_ROADMAP,
      draftStatus: {
        latestSnapshotId: SNAP_SAVED,
        publication: {
          snapshotId: SNAP_SAVED,
          publishedAt: "2026-12-18T11:00:00Z",
        },
        hasUnpublishedChanges: false,
      },
    }
    let finishListRead: (() => void) | undefined
    const listSpy = vi.spyOn(repository, "listRoadmaps").mockImplementation(
      () =>
        new Promise((resolve) => {
          finishListRead = () => {
            resolve([publishedV2])
          }
        }),
    )

    act(() => {
      scratchDouble.saveAndPublishes[0]?.control.resolve(saved(publishedV2))
    })

    const pageMain = document.querySelector("main")
    if (!pageMain) throw new Error("Expected <main> element")
    await waitFor(() => {
      expect(pageMain).toHaveTextContent(
        "Published · 18 December 2026 · No unpublished draft changes.",
      )
    })

    act(() => {
      finishListRead?.()
    })

    await waitFor(() => {
      expect(
        main().getByText(
          "Changes saved and published. The public site shows them after its next update.",
        ),
      ).toBeVisible()
    })
    expect(
      main().queryByRole("button", { name: "Publish now…" }),
    ).not.toBeInTheDocument()
    listSpy.mockRestore()
  })

  it("opens 2A2 directly from the 2B1 SplitButton caret without Back, returns focus to the caret on Cancel, and publishes atomically (STY-217 S1, S3)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openDraftRoadmap()

    await editItemTitleAndSync(user, scratchDouble, "Split button edit")

    expect(
      main().getByRole("group", { name: "Save options" }),
    ).toBeInTheDocument()
    const caret = main().getByRole("button", { name: "More save options" })
    await user.click(caret)
    await user.click(
      await screen.findByRole("menuitem", { name: "Save and publish…" }),
    )

    const step2 = await screen.findByRole("dialog", {
      name: "Save and publish NHS Wales App?",
    })
    expect(
      within(step2).queryByRole("button", { name: "Back" }),
    ).not.toBeInTheDocument()

    // Cancel returns focus directly to the SplitButton caret.
    await user.click(within(step2).getByRole("button", { name: "Cancel" }))
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", {
          name: "Save and publish NHS Wales App?",
        }),
      ).not.toBeInTheDocument()
    })
    expect(caret).toHaveFocus()

    // Open again via caret and confirm atomic publish.
    await user.click(caret)
    await user.click(
      await screen.findByRole("menuitem", { name: "Save and publish…" }),
    )
    const reopened = await screen.findByRole("dialog", {
      name: "Save and publish NHS Wales App?",
    })
    await user.click(
      within(reopened).getByRole("button", { name: "Save and publish" }),
    )
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })

    act(() => {
      scratchDouble.saveAndPublishes[0]?.control.resolve(
        saved({
          ...PUBLISHED_ROADMAP,
          draftStatus: {
            latestSnapshotId: SNAP_SAVED,
            publication: {
              snapshotId: SNAP_SAVED,
              publishedAt: "2026-12-18T11:30:00Z",
            },
            hasUnpublishedChanges: false,
          },
        }),
      )
    })

    await waitFor(() => {
      expect(
        main().getByText(
          "Changes saved and published. The public site shows them after its next update.",
        ),
      ).toBeVisible()
    })
  })

  it("routes 409 roadmap.conflict on POST .../save-and-publish through 2C3 and always reopens 2A1 with note & tick preserved (STY-217 D2)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openDraftRoadmap()

    await editItemTitleAndSync(user, scratchDouble, "Conflicting atomic edit")

    await user.click(main().getByRole("button", { name: "More save options" }))
    await user.click(
      await screen.findByRole("menuitem", { name: "Save and publish…" }),
    )
    const step2 = await screen.findByRole("dialog", {
      name: "Save and publish NHS Wales App?",
    })
    await user.type(
      within(step2).getByLabelText("Note for version history (optional)"),
      "Kept across conflict",
    )
    await user.click(
      within(step2).getByRole("checkbox", { name: "Mark as updated today" }),
    )
    await user.click(
      within(step2).getByRole("button", { name: "Save and publish" }),
    )

    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(2)
    })
    act(() => {
      scratchDouble.writes[1]?.control.resolve(
        written(SCRATCH_TEST_VERSION_2, SCRATCH_TEST_TIME_1 + 1000),
      )
    })
    await waitFor(() => {
      expect(scratchDouble.saveAndPublishes).toHaveLength(1)
    })

    act(() => {
      scratchDouble.saveAndPublishes[0]?.control.resolve({
        status: "refused",
        conflicts: [
          {
            subject: "item",
            item: {
              item: ITEM,
              position: 0,
              fields: {
                title: {
                  base: "Book GP appointments",
                  value: "Conflicting atomic edit",
                },
              },
            },
            field: "title",
            base: "Book GP appointments",
            pending: "Conflicting atomic edit",
            current: "Co-lead updated title",
          },
        ],
        missingItems: [],
      })
    })

    // While conflict is unresolved (2B3), both Save to shared draft and caret are aria-disabled.
    const reviewButton = await (
      await findMain()
    ).findByRole("button", {
      name: "Review the changes",
    })
    expect(
      main().getByRole("button", { name: "Save to shared draft" }),
    ).toHaveAttribute("aria-disabled", "true")
    expect(
      main().getByRole("button", { name: "More save options" }),
    ).toHaveAttribute("aria-disabled", "true")

    await user.click(reviewButton)
    const conflictDialog = await screen.findByRole("dialog", {
      name: "Someone else saved changes to the shared draft",
    })
    await user.click(
      within(conflictDialog).getByRole("button", { name: /Keep mine/ }),
    )
    await user.click(
      within(conflictDialog).getByRole("button", {
        name: "Save to shared draft",
      }),
    )

    // Reopens 2A1 (never silently publishing or jumping to 2A2) with note & tick preserved.
    const reopenedStep1 = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(reopenedStep1).getByLabelText(
        "Note for version history (optional)",
      ),
    ).toHaveValue("Kept across conflict")
    expect(
      within(reopenedStep1).getByRole("checkbox", {
        name: "Mark as updated today",
      }),
    ).toBeChecked()
  })

  it("hides every Save and publish control for a member without canPublish and keeps unpublished primary Save to shared draft unpublished (ADR-019, STY-217 S1)", async () => {
    const user = userEvent.setup()
    const editorOnlyUnpublished: Roadmap = {
      ...UNPUBLISHED_ROADMAP,
      canEdit: true,
      canPublish: false,
    }
    const { scratchDouble } = await openDraftRoadmap({
      roadmap: editorOnlyUnpublished,
      items: [ITEM],
    })

    await editItemTitleAndSync(user, scratchDouble, "Editor-only draft edit")

    // SplitButton collapses to a plain Button with no group and no caret.
    expect(main().queryByRole("group", { name: "Save options" })).toBeNull()
    expect(
      main().queryByRole("button", { name: "More save options" }),
    ).not.toBeInTheDocument()
    expect(
      main().queryByRole("button", { name: /Save and publish/i }),
    ).not.toBeInTheDocument()

    // 2A1 hides Save and publish… completely, and primary Save calls POST .../save (never save-and-publish).
    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const dialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(dialog).queryByRole("button", { name: /Save and publish/i }),
    ).not.toBeInTheDocument()
    await user.click(
      within(dialog).getByRole("button", { name: "Save to shared draft" }),
    )

    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    expect(scratchDouble.saveAndPublishes).toHaveLength(0)

    act(() => {
      scratchDouble.draftSaves[0]?.control.resolve(
        saved({
          ...editorOnlyUnpublished,
          published: false,
          draftStatus: {
            latestSnapshotId: SNAP_SAVED,
            publication: null,
            hasUnpublishedChanges: true,
          },
        }),
      )
    })
    await findSavedNotice()
    expect(main().getByText("Not published")).toBeInTheDocument()
  })

  it("renders Welsh 2A2 and 2B1 split button with zero scratch wording (STY-217 S3, STY-218 D8)", async () => {
    const user = userEvent.setup()
    const { scratchDouble } = await openDraftRoadmap({
      roadmap: UNPUBLISHED_ROADMAP,
      items: [ITEM],
      language: "cy",
    })

    await user.click(
      main().getByRole("button", { name: "Golygu Book GP appointments" }),
    )
    const editDialog = await screen.findByRole("dialog", {
      name: "Golygu'r eitem hon",
    })
    const titleField = within(editDialog).getByLabelText("Teitl (Saesneg)")
    await user.clear(titleField)
    await user.type(titleField, "Golygiad Cymraeg")
    await user.click(
      within(editDialog).getByRole("button", { name: "Gorffen" }),
    )
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    act(() => {
      scratchDouble.writes[0]?.control.resolve(written(VERSION_1, T1))
    })
    await waitFor(() => {
      expect(
        main().getByText(/Wedi'u cadw'n breifat · \d{2}:\d{2}/),
      ).toBeInTheDocument()
    })

    expect(
      main().getByRole("group", { name: "Dewisiadau cadw" }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Cadw i'r drafft a rennir" }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Gwaredu golygiadau preifat" }),
    ).toBeInTheDocument()

    await user.click(
      main().getByRole("button", { name: "Rhagor o ddewisiadau cadw" }),
    )
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Cadw a chyhoeddi…",
      }),
    )
    const cyStep2 = await screen.findByRole("dialog", {
      name: /Cadw a chyhoeddi/,
    })
    expect(cyStep2).toHaveTextContent(
      /Bydd y fersiwn a gyhoeddir yn cynnwys y drafft a rennir presennol/,
    )
    expect(document.body.textContent).not.toMatch(/\bscratch\b/i)
  })
})

describe("STY-249 draft header publication banner with private edits and compact Publish roadmap button", () => {
  const DRAFT_AHEAD_ROADMAP: Roadmap = {
    ...PUBLISHED_ROADMAP,
    hasScratch: true,
    draftStatus: {
      latestSnapshotId: SNAP_SAVED,
      publication: {
        snapshotId: SNAP_PUBLISHED,
        publishedAt: "2026-12-10T09:00:00Z",
      },
      hasUnpublishedChanges: true,
    },
  }

  it("keeps 'Unpublished draft changes' while initial scratch hydration is pending or failed, then switches to 'Unpublished changes' once private edits are overlaid and reverts on save or discard (S1, D3)", async () => {
    const user = userEvent.setup()
    const scratchDouble = createControlledScratchRepository()
    const snapshotsRepository = makeDraftSnapshotsRepository(
      DRAFT_AHEAD_ROADMAP,
      [ITEM],
    )
    const repository = createInMemoryRoadmapRepository([DRAFT_AHEAD_ROADMAP], {
      [DRAFT_AHEAD_ROADMAP.id]: [ITEM],
    })

    await renderWithProviders({
      path: `/dhcw/roadmaps/${DRAFT_AHEAD_ROADMAP.id}`,
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
      repository,
      scratchRepositoryFor: () => scratchDouble.repository,
      snapshotsRepositoryFor: () => snapshotsRepository,
    })

    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(1)
    })
    // Pending initial hydration: even with roadmap.hasScratch=true, no edits are overlaid yet.
    expect(main().getByText("Unpublished draft changes")).toBeInTheDocument()
    expect(main().queryByText("Unpublished changes")).toBeNull()

    // Failed initial hydration: banner stays "Unpublished draft changes".
    act(() => {
      scratchDouble.reads[0]?.control.reject(new AppError("network"))
    })
    await waitFor(() => {
      expect(
        main().getByText("Couldn't load your private edits"),
      ).toBeInTheDocument()
    })
    expect(main().getByText("Unpublished draft changes")).toBeInTheDocument()
    expect(main().queryByText("Unpublished changes")).toBeNull()

    // Retry hydration and resolve with a stored private edit -> switches immediately to combined copy.
    await user.click(main().getByRole("button", { name: "Retry" }))
    await waitFor(() => {
      expect(scratchDouble.reads).toHaveLength(2)
    })
    act(() => {
      scratchDouble.reads[1]?.control.resolve(
        loaded({
          version: VERSION_1,
          updatedAt: T1,
          changes: {
            ...NO_CHANGES,
            roadmap: {
              statusLabel: { base: "", value: "Private beta" },
            },
          },
        }),
      )
    })

    await waitFor(() => {
      expect(main().getByText("Unpublished changes")).toBeInTheDocument()
    })
    expect(
      main().getByText(
        "You're viewing the latest shared draft and your private edits. The public site shows the version published on 10 December 2026.",
      ),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "View published version" }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("button", { name: "Snapshots" }),
    ).toBeInTheDocument()
    expect(
      main().getByRole("link", { name: "Publish latest" }),
    ).toBeInTheDocument()

    // Discarding the private edit immediately reverts the banner to "Unpublished draft changes".
    await user.click(
      main().getByRole("button", { name: "Discard private edits" }),
    )
    const discardDialog = await screen.findByRole("alertdialog", {
      name: "Discard your private edits?",
    })
    await user.click(
      within(discardDialog).getByRole("button", {
        name: "Discard private edits",
      }),
    )
    await waitFor(() => {
      expect(scratchDouble.discards).toHaveLength(1)
    })
    act(() => {
      scratchDouble.discards[0]?.control.resolve({ status: "discarded" })
    })
    await waitFor(() => {
      expect(main().getByText("Unpublished draft changes")).toBeInTheDocument()
    })
    expect(main().queryByText("Unpublished changes")).toBeNull()

    // A fresh unsynced local edit immediately switches back before PUT .../scratch resolves.
    await user.click(
      main().getByRole("button", { name: "Edit Book GP appointments" }),
    )
    const editDialog = await screen.findByRole("dialog", {
      name: "Edit this item",
    })
    const titleField = within(editDialog).getByLabelText("Title")
    await user.clear(titleField)
    await user.type(titleField, "Book GP appointments locally")
    await user.click(within(editDialog).getByRole("button", { name: "Done" }))

    await waitFor(() => {
      expect(main().getByText("Unpublished changes")).toBeInTheDocument()
    })
    // Resolve sync, then save to shared draft -> reverts to "Unpublished draft changes".
    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    act(() => {
      scratchDouble.writes[0]?.control.resolve(written(VERSION_2, T1 + 1000))
    })
    await waitFor(() => {
      expect(
        main().getByText(/Saved privately · \d{2}:\d{2}/),
      ).toBeInTheDocument()
    })

    await user.click(
      main().getByRole("button", { name: "Save to shared draft" }),
    )
    const saveDialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    await user.click(
      within(saveDialog).getByRole("button", { name: "Save to shared draft" }),
    )
    await waitFor(() => {
      expect(scratchDouble.draftSaves).toHaveLength(1)
    })
    const savedV3: Roadmap = {
      ...DRAFT_AHEAD_ROADMAP,
      hasScratch: false,
      draftStatus: {
        latestSnapshotId: SNAP_NEWER,
        publication: {
          snapshotId: SNAP_PUBLISHED,
          publishedAt: "2026-12-10T09:00:00Z",
        },
        hasUnpublishedChanges: true,
      },
    }
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, savedV3)
    })
    act(() => {
      scratchDouble.draftSaves[0]?.control.resolve(saved(savedV3))
    })

    await waitFor(() => {
      expect(main().getByText("Unpublished draft changes")).toBeInTheDocument()
    })
    expect(main().queryByText("Unpublished changes")).toBeNull()
  })

  it("keeps 'Unpublished changes' after mid-edit 403 access loss until local edits are discarded (S1, D3)", async () => {
    const user = userEvent.setup()
    const { scratchDouble, repository } = await openDraftRoadmap({
      roadmap: { ...DRAFT_AHEAD_ROADMAP, hasScratch: false },
    })

    await user.click(
      main().getByRole("button", { name: "Edit Book GP appointments" }),
    )
    const editDialog = await screen.findByRole("dialog", {
      name: "Edit this item",
    })
    const titleField = within(editDialog).getByLabelText("Title")
    await user.clear(titleField)
    await user.type(titleField, "Book GP appointments after revocation")
    await user.click(within(editDialog).getByRole("button", { name: "Done" }))

    await waitFor(() => {
      expect(scratchDouble.writes).toHaveLength(1)
    })
    repository.coLead((list) => {
      Object.assign(list[0] ?? {}, {
        canEdit: false,
        canPublish: false,
        hasScratch: false,
      })
    })
    act(() => {
      scratchDouble.writes[0]?.control.reject(new AppError("forbidden"))
    })

    await waitFor(() => {
      expect(
        main().getByText("You can no longer edit this roadmap"),
      ).toBeInTheDocument()
    })
    // Un-discarded local edits remain overlaid on screen, so the banner keeps combined wording.
    expect(main().getByText("Unpublished changes")).toBeInTheDocument()

    // Discarding removes the local overlay and reverts the banner to shared-draft wording.
    await user.click(
      main().getByRole("button", { name: "Discard private edits" }),
    )
    const discardDialog = await screen.findByRole("alertdialog", {
      name: "Discard edits from this tab?",
    })
    await user.click(
      within(discardDialog).getByRole("button", {
        name: "Discard edits",
      }),
    )

    await waitFor(() => {
      expect(main().getByText("Unpublished draft changes")).toBeInTheDocument()
    })
    expect(main().queryByText("Unpublished changes")).toBeNull()
  })

  it("keeps 3A1 up-to-date and 3A4 Not published copy unchanged when private edits exist, with an icon-free Publish roadmap button (S1, S2, D2, D4)", async () => {
    const user = userEvent.setup()
    const { scratchDouble, unmount } = await openDraftRoadmap({
      roadmap: PUBLISHED_ROADMAP,
    })
    await editItemTitleAndSync(user, scratchDouble, "Private edit on 3A1")
    expect(screen.getByRole("main")).toHaveTextContent(
      "Published · 10 December 2026 · No unpublished draft changes.",
    )
    expect(main().queryByText("Unpublished changes")).toBeNull()
    unmount()

    const unpublished = await openDraftRoadmap({
      roadmap: UNPUBLISHED_ROADMAP,
    })
    await editItemTitleAndSync(
      user,
      unpublished.scratchDouble,
      "Private edit on 3A4",
    )
    expect(main().getByText("Not published")).toBeInTheDocument()
    expect(main().queryByText("Unpublished changes")).toBeNull()
    const publishButton = main().getByRole("button", {
      name: "Publish roadmap",
    })
    expect(publishButton.querySelector("svg")).toBeNull()
  })
})
