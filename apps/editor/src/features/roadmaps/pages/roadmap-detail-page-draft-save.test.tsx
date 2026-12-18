import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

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
  const repository = createInMemoryRoadmapRepository([roadmap], {
    [roadmap.id]: [...items],
  })
  const rendered = await renderWithProviders({
    path: `/dhcw/roadmaps/${roadmap.id}`,
    authMode: "api",
    authState: apiConnected(createTestApiSession()),
    repository,
    scratchRepositoryFor: () => scratchDouble.repository,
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

afterEach(() => {
  vi.useRealTimers()
})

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

  it("warns about private edits on standalone Publish roadmap, hands off Save to shared draft first… and returns focus to the trigger on Cancel (S6, D8)", async () => {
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
    const dialog = await screen.findByRole("alertdialog", {
      name: "Publish National Data Resource?",
    })
    expect(dialog).toHaveTextContent(
      "Your 1 private edit stays private and won't be included in this publication.",
    )
    expect(
      within(dialog).getByRole("button", { name: "Publish roadmap" }),
    ).toBeVisible()

    // Click secondary "Save to shared draft first…" -> opens 2A1 without carrying publish intent.
    await user.click(
      within(dialog).getByRole("button", {
        name: "Save to shared draft first…",
      }),
    )
    const draftDialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(draftDialog).toHaveTextContent(
      "This roadmap isn't published, so nothing will be public.",
    )

    // Cancel returns focus straight back to the Publish roadmap trigger (S6, D8).
    await user.click(
      within(draftDialog).getByRole("button", { name: "Cancel" }),
    )
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Save to shared draft?" }),
      ).not.toBeInTheDocument()
    })
    expect(publishTrigger).toHaveFocus()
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

    // 1. Starts unpublished (3A4) with Publish roadmap button.
    expect(main().getByText("Not published")).toBeInTheDocument()
    await user.click(main().getByRole("button", { name: "Publish roadmap" }))
    const publishDialog = await screen.findByRole("alertdialog", {
      name: "Publish National Data Resource?",
    })
    await user.click(
      within(publishDialog).getByRole("button", { name: "Publish roadmap" }),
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

    // Immediately transitions to 3A1 quiet published line.
    await waitFor(() => {
      expect(screen.getByRole("main")).toHaveTextContent(
        "Published · 10 December 2026 · No unpublished draft changes.",
      )
    })
    expect(main().queryByText("Not published")).toBeNull()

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

    // 4. Unpublish via More -> immediately returns to 3A4 Not published.
    await user.click(main().getByRole("button", { name: "More" }))
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Unpublish roadmap",
      }),
    )
    const unpublishDialog = await screen.findByRole("alertdialog", {
      name: "Unpublish National Data Resource?",
    })
    await user.click(
      within(unpublishDialog).getByRole("button", {
        name: "Unpublish roadmap",
      }),
    )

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
    // reflect the saved draft status before listRoadmaps resolves.
    const pageMain = document.querySelector("main")
    if (!pageMain) throw new Error("Expected <main> element")
    await waitFor(() => {
      expect(
        within(pageMain).getByText("Unpublished draft changes"),
      ).toBeInTheDocument()
    })
    expect(
      within(pageMain).getByText(
        "You're viewing the shared draft. The public site shows the version published on 10 December 2026.",
      ),
    ).toBeInTheDocument()
    expect(listSpy).toHaveBeenCalled()

    act(() => {
      finishListRead?.()
    })
    await findSavedNotice()
    listSpy.mockRestore()
  })
})
