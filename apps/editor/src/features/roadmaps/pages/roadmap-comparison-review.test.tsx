import { onlineManager } from "@tanstack/react-query"
import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, it, expect, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { AppError } from "@/lib/errors"
import { withPublished, type Roadmap } from "@/domain/roadmap/roadmap"
import { WIDER_THAN_A_PHONE } from "@/lib/use-media-query"
import { deferred } from "@/test/deferred"
import { matchMediaQueries } from "@/test/media-query"
import { refreshHold } from "../testing/write-hold"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { createControlledScratchRepository } from "../editing/testing/controlled-scratch-repository"
import {
  COMPARISON_PATH,
  DRAFT,
  DRAFT_ID,
  DRAFT_PATH,
  loaded,
  main,
  PUBLISHED,
  item,
  PUBLISHED_ID,
  renderPage,
  ROADMAP,
} from "../testing/comparison-page"

const OTHER = "019b0000-0000-7000-8000-000000001003"
function listed(latestSnapshotId: string, snapshotId: string): Roadmap {
  return {
    ...ROADMAP,
    draftStatus: {
      latestSnapshotId,
      publication: { snapshotId, publishedAt: "2027-03-19T12:00:00Z" },
      hasUnpublishedChanges: latestSnapshotId !== snapshotId,
    },
  }
}
const publish = { name: "Publish this draft…" }
async function review(options: Parameters<typeof renderPage>[0] = {}) {
  const user = userEvent.setup()
  const scratch = createControlledScratchRepository()
  const page = await renderPage({ ...options, scratch: scratch.repository })
  await main().findByRole("region", { name: "Review changes" })
  const trigger = () => {
    const [button] = main().getAllByRole("button", publish)
    if (!button) throw new Error("Missing publish trigger")
    return button
  }
  const open = async (privateReadError?: AppError) => {
    await user.click(trigger())
    const dialog = within(
      await screen.findByRole("dialog", { name: "Publish this draft?" }),
    )
    await waitFor(() => {
      expect(scratch.privateChecks.length).toBeGreaterThan(0)
    })
    const lastCheck = scratch.privateChecks.at(-1)?.control
    if (privateReadError) lastCheck?.reject(privateReadError)
    else lastCheck?.resolve({ status: "absent" })
    const confirm = dialog.getByRole("button", { name: "Publish draft" })
    await waitFor(() => {
      expect(confirm).toBeEnabled()
    })
    return { dialog, confirm }
  }
  return { ...page, user, scratch, trigger, open }
}

const SUMMARY = { name: "Changes to publish" }

describe("The summary in the confirmation (STY-304)", () => {
  it("repeats the briefing's count and named removals, on the latest draft too (S1)", async () => {
    const { user, open } = await review()
    const briefing = main().getByRole("region", { name: "Briefing" })
    const count = within(briefing).getByText(/1 removed/).textContent
    await user.click(main().getByRole("tab", { name: "Latest draft" }))
    const { dialog } = await open()
    const summary = dialog.getByRole("region", SUMMARY)
    expect(summary.textContent).toContain(count)
    expect(summary).toHaveTextContent("Removed from Now · Letters")
  })

  it("reads in Welsh as the briefing does there (S1)", async () => {
    const user = userEvent.setup()
    await renderPage({
      language: "cy",
      scratch: createControlledScratchRepository().repository,
    })
    const briefing = await main().findByRole("region", { name: "Crynodeb" })
    const count = within(briefing).getByText(/tynnwyd 1/).textContent
    const [publishDraft] = main().getAllByRole("button", {
      name: "Cyhoeddi'r drafft hwn…",
    })
    if (!publishDraft) throw new Error("Missing publish trigger")
    await user.click(publishDraft)
    const summary = await screen.findByRole("region", {
      name: "Newidiadau i'w cyhoeddi",
    })
    expect(summary.textContent).toContain(count)
    expect(summary).toHaveTextContent("Tynnwyd o Nawr · Letters")
  })

  it("claims no changes where only Last updated changed (S3)", async () => {
    const { open } = await review({
      draft: loaded({
        ...DRAFT,
        items: PUBLISHED.items,
        roadmap: { ...PUBLISHED.roadmap, lastUpdated: "2027-03-18" },
      }),
    })
    const { dialog } = await open()
    expect(dialog.queryByRole("region", SUMMARY)).toBeNull()
  })
})

/** What acts on the versions, at the top of the paper called `name`. */
const versionActions = (name: string) =>
  within(main().getByRole("region", { name }))
    .getAllByRole("button", { name: /^(Publish this draft|Compare with)…$/ })
    .map(({ textContent }) => textContent)

describe("The top of a review (STY-303)", () => {
  it("switches its pages by the keyboard, on tabs that keep focus (S1)", async () => {
    const { user } = await review()
    const tabs = () => within(main().getByRole("tablist"))
    expect(
      tabs()
        .getAllByRole("tab")
        .map(({ textContent }) => textContent),
    ).toEqual(["Changes", "Latest draft", "Published version"])

    act(() => {
      tabs().getByRole("tab", { selected: true }).focus()
    })
    for (const page of ["Latest draft", "Published version"]) {
      await user.keyboard("{ArrowRight}{Enter}")
      expect(main().getByRole("tab", { selected: true })).toHaveFocus()
      expect(main().getByRole("tabpanel", { name: page })).toBeVisible()
      expect(main().getByRole("region", { name: page })).toBeVisible()
    }
    await user.keyboard("{Home}{Enter}")
    expect(main().getByRole("tab", { selected: true })).toHaveFocus()
    expect(main().getByRole("tabpanel", { name: "Changes" })).toBeVisible()
  })

  it("publishes before it compares, above the briefing (S2)", async () => {
    const { user } = await review()
    const both = ["Publish this draft…", "Compare with…"]
    expect(versionActions("Review changes")).toEqual(both)
    await user.click(main().getByRole("tab", { name: "Latest draft" }))
    expect(versionActions("Latest draft")).toEqual(both)
    await user.click(main().getByRole("tab", { name: "Published version" }))
    expect(versionActions("Published version")).toEqual(["Compare with…"])
  })

  it("keeps publishing after the words that say why where nothing differs (S2)", async () => {
    await review({ draft: loaded({ ...DRAFT, items: PUBLISHED.items }) })
    expect(versionActions("Review changes")).toEqual(["Compare with…"])
    expect(main().getByRole("button", publish)).toBeVisible()
  })
})

describe("Review changes (STY-293)", () => {
  it("says Read only beside Copy link on a full version, and nothing on Changes (STY-305 S1, D3)", async () => {
    matchMediaQueries(WIDER_THAN_A_PHONE)
    const { user } = await review()
    expect(main().queryByText("Read only")).toBeNull()
    await user.click(main().getByRole("tab", { name: "Latest draft" }))
    const banner = main().getByRole("region", { name: "Latest draft" })
    expect(main().getByText("Read only")).toBeVisible()
    expect(within(banner).queryByText("Read only")).toBeNull()
  })

  it("copies the displayed save, keeps the comparison open and publishes only its reviewed pair, even with the IDs reversed", async () => {
    const { user, repository, scratch, open } = await review({
      path: DRAFT_PATH + "/compare/" + PUBLISHED_ID + "/" + DRAFT_ID,
      draft: loaded({
        ...DRAFT,
        note: "Agreed at the meeting",
        roadmap: { ...DRAFT.roadmap, lastUpdated: "2027-03-18" },
      }),
    })
    const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue()
    await user.click(main().getByRole("button", { name: "Show full briefing" }))
    await user.click(main().getByRole("tab", { name: "Published version" }))
    expect(main().queryByRole("button", publish)).toBeNull()
    await user.click(
      main().getByRole("button", { name: "Copy link to this saved version" }),
    )
    expect(copy).toHaveBeenCalledWith(
      expect.stringContaining("#" + DRAFT_PATH + "/snapshots/" + PUBLISHED_ID),
    )
    await user.click(main().getByRole("tab", { name: "Changes" }))
    expect(
      main().getByRole("button", { name: "Hide full briefing" }),
    ).toBeVisible()
    await user.click(main().getByRole("tab", { name: "Latest draft" }))
    const { dialog, confirm } = await open()
    expect(dialog.getByText("Agreed at the meeting")).toBeVisible()
    expect(
      dialog.getByText(/Last updated will change to 18 March 2027/),
    ).toBeVisible()
    expect(
      dialog.getByText(/replace the version saved on 21 January 2027/),
    ).toBeVisible()
    await user.click(confirm)
    await waitFor(() => {
      expect(scratch.publishSnapshots).toHaveLength(1)
    })
    expect(scratch.publishSnapshots[0]?.input).toEqual({
      snapshotId: DRAFT_ID,
      expectedPublishedSnapshotId: PUBLISHED_ID,
    })
    const roadmap = listed(DRAFT_ID, DRAFT_ID)
    vi.spyOn(repository, "listRoadmaps").mockResolvedValue([roadmap])
    scratch.publishSnapshots[0]?.control.resolve({
      status: "published",
      roadmap,
      replayed: false,
    })
    expect(
      await main().findByText(/Published the version saved on 18 March/),
    ).toBeVisible()
    expect(main().queryByRole("button", publish)).toBeNull()
    await user.click(main().getByRole("button", { name: "Dismiss message" }))
    expect(main().queryByText(/already published/)).toBeNull()
  })

  it.each([
    ["a newer draft", listed(OTHER, PUBLISHED_ID), /A newer draft/],
    [
      "a different publication",
      listed(DRAFT_ID, OTHER),
      /The published version has changed/,
    ],
    [
      "a newer published draft",
      listed(OTHER, OTHER),
      /A newer version is now published/,
    ],
    ["unpublication", withPublished(ROADMAP, false), /no longer published/],
    [
      "the candidate already published",
      listed(DRAFT_ID, DRAFT_ID),
      /The selected draft is already published/,
    ],
    [
      "lost permission",
      { ...ROADMAP, canPublish: false },
      /can no longer publish/,
    ],
  ] as const)(
    "withholds publication after the opening check finds %s",
    async (_, roadmap, message) => {
      const { user, repository, scratch, trigger } = await review()
      vi.spyOn(repository, "listRoadmaps").mockResolvedValue([roadmap])
      await user.click(trigger())
      expect(await main().findByText(message)).toBeVisible()
      if (roadmap.draftStatus?.publication?.snapshotId === DRAFT_ID) {
        await user.click(
          main().getByRole("tab", { name: "Original publication" }),
        )
        expect(main().getByText(message)).toBeVisible()
        expect(
          main().getByRole("region", { name: "Earlier version" }),
        ).toBeVisible()
      }
      if (
        roadmap.draftStatus?.publication?.snapshotId === OTHER &&
        roadmap.draftStatus.latestSnapshotId === OTHER
      ) {
        expect(
          main().getByRole("link", { name: "View published version" }),
        ).toHaveAttribute("href", DRAFT_PATH + "/snapshots/" + OTHER)
      }
      expect(main().queryByRole("button", publish)).toBeNull()
      expect(scratch.publishSnapshots).toHaveLength(0)
    },
  )
  it("checks again on submit and keeps the earlier draft open when a colleague saved during confirmation", async () => {
    const { user, repository, scratch, open } = await review()
    const { confirm } = await open()
    vi.spyOn(repository, "listRoadmaps").mockResolvedValue([
      listed(OTHER, PUBLISHED_ID),
    ])
    await user.click(confirm)
    expect(
      await main().findByRole("link", { name: "Review latest draft" }),
    ).toHaveAttribute("href", COMPARISON_PATH.replace(DRAFT_ID, OTHER))
    expect(
      main().getByRole("link", {
        name: "Open the reviewed draft as an earlier version",
      }),
    ).toHaveAttribute("href", DRAFT_PATH + "/snapshots/" + DRAFT_ID)
    await user.click(main().getByRole("tab", { name: "Latest draft" }))
    expect(
      main().getByRole("region", { name: "Earlier version" }),
    ).toHaveTextContent("Carys Evans")
    expect(scratch.publishSnapshots).toHaveLength(0)
  })
  it("blocks a private edit retry during the final confirmation check", async () => {
    const { user, repository, scratch, open } = await review()
    const { confirm, dialog } = await open(new AppError("network"))
    const retry = dialog.getByRole("button", { name: "Retry" })
    expect(retry).toBeEnabled()
    const check = deferred<Roadmap[]>()
    vi.spyOn(repository, "listRoadmaps").mockReturnValueOnce(check.promise)
    await user.click(confirm)
    expect(retry).toHaveAttribute("aria-disabled", "true")
    await user.click(retry)
    expect(scratch.privateChecks).toHaveLength(1)
    await user.click(dialog.getByRole("button", { name: "Cancel" }))
    check.resolve([ROADMAP])
    expect(scratch.publishSnapshots).toHaveLength(0)
  })
  it("does not carry publication across cancellation of the final check", async () => {
    const { user, repository, scratch, open } = await review()
    const { confirm, dialog } = await open()
    const check = deferred<Roadmap[]>()
    const read = vi
      .spyOn(repository, "listRoadmaps")
      .mockReturnValueOnce(check.promise)
    await user.click(confirm)
    expect(read).toHaveBeenCalled()
    await user.click(dialog.getByRole("button", { name: "Cancel" }))
    await act(async () => {
      check.resolve([ROADMAP])
      await check.promise
    })
    expect(scratch.publishSnapshots).toHaveLength(0)
  })
  it("offers publication at the end even for one change and a single long item", async () => {
    const { user } = await review({
      published: loaded({ ...PUBLISHED, items: [] }),
      draft: loaded({
        ...DRAFT,
        items: [
          item("Send a message", "now", {
            en: "More details. ".repeat(100),
            cy: "",
          }),
        ],
      }),
    })
    expect(main().getAllByRole("button", publish)).toHaveLength(2)
    await user.click(main().getByRole("tab", { name: "Latest draft" }))
    expect(main().getAllByRole("button", publish)).toHaveLength(2)
  })
  it("keeps ordinary list retries after switching view in a review", async () => {
    const { user, repository, queryClient } = await review()
    await user.click(main().getByRole("tab", { name: "Latest draft" }))
    const read = vi
      .spyOn(repository, "listRoadmaps")
      .mockRejectedValueOnce(new AppError("network"))
    await act(() =>
      queryClient.invalidateQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      }),
    )
    expect(read).toHaveBeenCalledTimes(2)
  })
  it("doesn't publish on reconnect after an offline confirmation", async () => {
    const { user, scratch, open } = await review()
    const { confirm, dialog } = await open()
    onlineManager.setOnline(false)
    try {
      await user.click(confirm)
    } finally {
      onlineManager.setOnline(true)
    }
    expect(await dialog.findByRole("button", { name: "Retry" })).toBeVisible()
    expect(scratch.publishSnapshots).toHaveLength(0)
  })
  it("doesn't accept cached data from a cancelled final read", async () => {
    const { user, repository, queryClient, scratch, open } = await review()
    const { confirm, dialog } = await open()
    const check = deferred<Roadmap[]>()
    vi.spyOn(repository, "listRoadmaps").mockReturnValueOnce(check.promise)
    await user.click(confirm)
    await act(() =>
      queryClient.cancelQueries({ queryKey: roadmapKeysFor("dhcw").list() }),
    )
    expect(await dialog.findByRole("button", { name: "Retry" })).toBeVisible()
    expect(scratch.publishSnapshots).toHaveLength(0)
  })
  it("forgets submission after a connection loss during the final read", async () => {
    const { user, repository, scratch, open } = await review()
    const { confirm, dialog } = await open()
    const check = deferred<Roadmap[]>()
    vi.spyOn(repository, "listRoadmaps").mockReturnValueOnce(check.promise)
    await user.click(confirm)
    onlineManager.setOnline(false)
    onlineManager.setOnline(true)
    check.resolve([ROADMAP])
    expect(await dialog.findByRole("button", { name: "Retry" })).toBeVisible()
    expect(scratch.publishSnapshots).toHaveLength(0)
  })
  it("does not submit if a replacement read supersedes the final check", async () => {
    const { user, repository, queryClient, scratch, open } = await review()
    const { confirm, dialog } = await open()
    const check = deferred<Roadmap[]>()
    vi.spyOn(repository, "listRoadmaps").mockReturnValueOnce(check.promise)
    await user.click(confirm)
    await act(() =>
      queryClient.invalidateQueries({
        queryKey: roadmapKeysFor("dhcw").list(),
      }),
    )
    expect(await dialog.findByRole("button", { name: "Retry" })).toBeVisible()
    expect(scratch.publishSnapshots).toHaveLength(0)
  })
  it("stops when permission is withdrawn during confirmation", async () => {
    const { user, repository, scratch, open } = await review()
    const { confirm } = await open()
    vi.spyOn(repository, "listRoadmaps").mockResolvedValue([
      { ...ROADMAP, canPublish: false },
    ])
    await user.click(confirm)
    expect(await main().findByText(/can no longer publish/)).toBeVisible()
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(main().queryByRole("button", publish)).toBeNull()
    expect(scratch.publishSnapshots).toHaveLength(0)
  })
  it.each(["session", "network"] as const)(
    "requires a new click after recovery from a %s failure at submit",
    async (failure) => {
      const { user, repository, authClient, scratch, open } = await review()
      const { confirm, dialog } = await open()
      vi.spyOn(repository, "listRoadmaps").mockRejectedValueOnce(
        failure === "session"
          ? new AppError("unauthenticated", { status: 401 })
          : new AppError("network", { retryable: true }),
      )
      await user.click(confirm)
      if (failure === "session") {
        await waitFor(() => {
          expect(authClient.getSnapshot().status).toBe("expired")
        })
        act(() => {
          authClient.setState(apiConnected(createTestApiSession()))
        })
      } else {
        await user.click(await dialog.findByRole("button", { name: "Retry" }))
      }
      await waitFor(() => {
        expect(scratch.privateChecks).toHaveLength(2)
      })
      scratch.privateChecks[1]?.control.resolve({ status: "absent" })
      await waitFor(() => {
        expect(confirm).toBeEnabled()
      })
      expect(scratch.publishSnapshots).toHaveLength(0)
    },
  )
  it("keeps retry and a readable destination when the write cannot read the draft", async () => {
    const { user, scratch, open } = await review()
    const { confirm } = await open()
    await user.click(confirm)
    await waitFor(() => {
      expect(scratch.publishSnapshots).toHaveLength(1)
    })
    scratch.publishSnapshots[0]?.control.resolve({
      status: "snapshot-unreadable",
    })
    const alert = await main().findByRole("alert")
    expect(alert).not.toHaveTextContent("History")
    await user.click(
      within(alert).getByRole("button", { name: "Dismiss message" }),
    )
    expect(
      main().getByRole("link", { name: /Open the version saved/ }),
    ).toHaveAttribute("href", DRAFT_PATH + "/snapshots/" + PUBLISHED_ID)
    expect(main().queryByRole("button", publish)).toBeNull()
    await user.click(main().getByRole("button", { name: "Retry" }))
    expect((await main().findAllByRole("button", publish))[0]).toBeEnabled()
  })
  it("waits for the write hold to clear before announcing publication", async () => {
    const { user, repository, scratch, open } = await review()
    const { confirm } = await open()
    await user.click(confirm)
    await waitFor(() => {
      expect(scratch.publishSnapshots).toHaveLength(1)
    })
    const roadmap = listed(DRAFT_ID, DRAFT_ID)
    const read = vi
      .spyOn(repository, "listRoadmaps")
      .mockRejectedValue(new AppError("network"))
    scratch.publishSnapshots[0]?.control.resolve({
      status: "published",
      roadmap,
      replayed: false,
    })
    const hold = await screen.findByRole("alertdialog", {
      name: "This roadmap was published",
    })
    expect(screen.queryByRole("button", { name: /Copy link/ })).toBeNull()
    expect(
      screen.queryByRole("link", { name: "Back to shared draft" }),
    ).toBeNull()
    expect(screen.queryByText(/already published/)).toBeNull()
    read.mockResolvedValue([roadmap])
    await refreshHold(user, hold)
    expect(
      await main().findByText(/Published the version saved on/),
    ).toBeVisible()
    expect(main().queryByText(/already published/)).toBeNull()
  })
  it("offers Refresh instead of a backwards link when a copied draft is newer than the cached list", async () => {
    const user = userEvent.setup()
    const { repository } = await renderPage({
      roadmap: listed(OTHER, PUBLISHED_ID),
    })
    const refresh = await main().findByRole("button", { name: "Refresh" })
    expect(
      main().queryByRole("link", { name: "Review latest draft" }),
    ).toBeNull()
    vi.spyOn(repository, "listRoadmaps").mockResolvedValue([ROADMAP])
    await user.click(refresh)
    expect(
      await main().findByRole("region", { name: "Review changes" }),
    ).toBeVisible()
  })
  it("requires a fresh comparison after a publication conflict", async () => {
    const { user, repository, scratch, open } = await review()
    const { confirm } = await open()
    await user.click(confirm)
    await waitFor(() => {
      expect(scratch.publishSnapshots).toHaveLength(1)
    })
    const roadmap = listed(DRAFT_ID, OTHER)
    vi.spyOn(repository, "listRoadmaps").mockResolvedValue([roadmap])
    scratch.publishSnapshots[0]?.control.resolve({ status: "changed", roadmap })
    expect(
      await main().findByRole("link", { name: "Review latest draft" }),
    ).toHaveAttribute("href", COMPARISON_PATH.replace(PUBLISHED_ID, OTHER))
    expect(main().queryByRole("button", publish)).toBeNull()
  })
  it("doesn't offer publication to a reader or for a stale pair", async () => {
    const { user, repository, queryClient } = await review({
      roadmap: { ...ROADMAP, canPublish: false },
    })
    expect(main().queryByRole("button", publish)).toBeNull()
    expect(versionActions("Review changes")).toEqual(["Compare with…"])
    await user.click(main().getByRole("tab", { name: "Latest draft" }))
    expect(main().queryByRole("button", publish)).toBeNull()
    vi.spyOn(repository, "listRoadmaps").mockResolvedValue([
      listed(OTHER, PUBLISHED_ID),
    ])
    await act(() => queryClient.refetchQueries({ type: "active" }))
    expect(main().queryByRole("button", publish)).toBeNull()
  })
})
