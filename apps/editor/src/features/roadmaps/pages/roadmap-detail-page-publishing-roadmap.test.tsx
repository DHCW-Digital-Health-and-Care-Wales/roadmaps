import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { ContractWrite } from "@/domain/roadmap/testing/contract-write"
import type { SyncFault } from "@/domain/roadmap/testing/roadmap-repository-contract"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import {
  findReconnectDialog,
  reconnectFromDialog,
} from "@/features/auth/testing/reconnect-dialog"
import type { Language } from "@/i18n"
import { connected } from "@/test/connected-state"
import { renderWithProviders } from "@/test/render-with-providers"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { holdCall } from "../testing/held-call"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { editRoadmapText } from "../testing/roadmap-dialog"
import {
  chooseFromMore,
  closeConflictReview,
  findRefusal,
  main,
  moreButton,
  openConflictReview,
  openMore,
} from "../testing/roadmap-page"
import { expectOpeningFocus } from "../testing/opening-focus"
import { expectWriteHold } from "../testing/write-hold"

const draft = createTestRoadmap("producta", "Product A roadmap", {
  published: false,
  statusLabel: { en: "Beta", cy: "" },
  colour: "#aabbcc",
})
const other = createTestRoadmap("productb", "Product B roadmap")
const item = createTestRoadmapItem("First item", { id: "item-1" })
const unplaced = createTestRoadmapItem("Undecided work", {
  id: "item-2",
  placement: null,
  writtenHorizon: "Soon",
})

const NO_ITEMS_LINE = "The public site will show it with no items."

interface Options {
  roadmaps?: Roadmap[]
  items?: RoadmapItem[]
  write?: ContractWrite
  syncFaults?: Record<string, SyncFault[]>
  language?: Language
}

async function renderPage({
  roadmaps = [draft, other],
  items = [item],
  write,
  syncFaults,
  language,
}: Options = {}) {
  const user = userEvent.setup()
  const repository = createInMemoryRoadmapRepository(
    roadmaps,
    { producta: items },
    { write, syncFaults },
  )
  const rendered = await renderWithProviders({
    path: "/roadmaps/producta",
    authState: connected,
    repository,
    ...(language ? { language } : {}),
  })
  // The items are read once a heading follows the product details': a placement's, or "No items yet".
  await waitFor(() => {
    expect(main().getAllByRole("heading", { level: 2 }).length).toBeGreaterThan(
      1,
    )
  })
  return { user, repository, ...rendered }
}

/** Chooses the action, then the dialog's button named `confirm`. */
async function choose(
  user: ReturnType<typeof userEvent.setup>,
  action: string,
  confirm = action,
) {
  await user.click(screen.getByRole("button", { name: action }))
  const dialog = await screen.findByRole("alertdialog")
  await user.click(within(dialog).getByRole("button", { name: confirm }))
}

/** The notice `line` is in. */
function noticeOf(line: HTMLElement): HTMLElement {
  const notice = line.closest<HTMLElement>("[role=status], [role=alert]")
  if (!notice) throw new Error("The line is in no notice")
  return notice
}

/** Edits the roadmap's status label in the roadmap dialog, leaving it pending. */
function editStatus(user: ReturnType<typeof userEvent.setup>) {
  return editRoadmapText(user, "Status", "Live")
}

describe("publishing or unpublishing a roadmap (STY-035)", () => {
  it("offers Publish roadmap beside a roadmap not published (S1)", async () => {
    await renderPage()

    expect(main().getByText("Not published")).toBeVisible()
    expect(
      main().getByRole("button", { name: "Publish roadmap" }),
    ).toBeVisible()
  })

  it("offers Unpublish roadmap beside a published roadmap (S1)", async () => {
    const { user } = await renderPage({
      roadmaps: [{ ...draft, published: true }, other],
    })

    expect(main().queryByText("Not published")).toBeNull()
    const menu = await openMore(user)
    expect(
      within(menu).getByRole("menuitem", { name: "Unpublish roadmap" }),
    ).toBeVisible()
  })

  it("leaves the list with its badge and no such action (S1, D5)", async () => {
    await renderWithProviders({
      path: "/",
      authState: connected,
      repository: createInMemoryRoadmapRepository([draft, other]),
    })

    expect(await main().findByText("Not published")).toBeVisible()
    expect(
      main().queryByRole("button", { name: /publish roadmap/i }),
    ).toBeNull()
  })

  it("asks to reconnect when the session has expired, then asks to publish (S1; STY-057)", async () => {
    const { user, authClient, repository } = await renderPage()

    act(() => {
      authClient.setState({ status: "expired" })
    })
    const action = screen.getByRole("button", { name: "Publish roadmap" })
    expect(action).toHaveAttribute("aria-disabled", "false")
    await user.click(action)
    await findReconnectDialog()
    await reconnectFromDialog(user)

    expect(
      await screen.findByRole("alertdialog", {
        name: "Publish Product A roadmap?",
      }),
    ).toBeVisible()
    expect((await repository.listRoadmaps())[0]?.published).toBe(false)
  })

  it("asks to reconnect when confirmed once the session has expired, then publishes (STY-057)", async () => {
    const { user, authClient, repository } = await renderPage()
    await user.click(main().getByRole("button", { name: "Publish roadmap" }))
    const dialog = await screen.findByRole("alertdialog", {
      name: "Publish Product A roadmap?",
    })

    act(() => {
      authClient.setState({ status: "expired" })
    })
    await user.click(
      within(dialog).getByRole("button", { name: "Publish roadmap" }),
    )
    await findReconnectDialog()
    expect((await repository.listRoadmaps())[0]?.published).toBe(false)
    await reconnectFromDialog(user)

    await waitFor(async () => {
      expect((await repository.listRoadmaps())[0]?.published).toBe(true)
    })
  })

  it("asks first, writes nothing on Cancel, then publishes and says so (S2)", async () => {
    const { user, repository } = await renderPage()

    await user.click(main().getByRole("button", { name: "Publish roadmap" }))
    const dialog = await screen.findByRole("alertdialog", {
      name: "Publish Product A roadmap?",
    })
    expect(
      within(dialog).getByText(
        "It shows on the public site after its next nightly update.",
      ),
    ).toBeVisible()
    // Nothing is pending, so nothing is listed as changing.
    expect(within(dialog).queryByText("What changes")).toBeNull()
    expect(within(dialog).queryByRole("list")).toBeNull()
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }))
    expect((await repository.listRoadmaps())[0]?.published).toBe(false)
    await expectOpeningFocus(() =>
      main().getByRole("button", { name: "Publish roadmap" }),
    )

    await choose(user, "Publish roadmap")

    // Its outcome shows at the foot, focus on it, as a publish's does (STY-052 D21).
    const published = await main().findByText(
      "Product A roadmap is published. The public site shows it after its next nightly update.",
    )
    expect(published).toBeVisible()
    await expectOpeningFocus(() => noticeOf(published))
    expect(main().queryByText("Not published")).toBeNull()
    const menu = await openMore(user)
    expect(
      within(menu).getByRole("menuitem", { name: "Unpublish roadmap" }),
    ).toBeVisible()
    expect((await repository.listRoadmaps())[0]?.published).toBe(true)
  })

  it("returns focus to More when Unpublish roadmap, chosen from it, is cancelled (STY-052 D6)", async () => {
    const { user, repository } = await renderPage({
      roadmaps: [{ ...draft, published: true }],
    })

    await chooseFromMore(user, "Unpublish roadmap")
    const dialog = await screen.findByRole("alertdialog", {
      name: "Unpublish Product A roadmap?",
    })
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }))

    await expectOpeningFocus(() => moreButton())
    expect((await repository.listRoadmaps())[0]?.published).toBe(true)
  })

  it("unpublishes the only published roadmap after asking, unchecked (S3)", async () => {
    const { user, repository } = await renderPage({
      roadmaps: [{ ...draft, published: true }],
      syncFaults: { producta: ["short-colour"] },
    })

    await chooseFromMore(user, "Unpublish roadmap")
    expect(
      within(
        await screen.findByRole("alertdialog", {
          name: "Unpublish Product A roadmap?",
        }),
      ).getByText("It leaves the public site after its next nightly update."),
    ).toBeVisible()
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Unpublish roadmap",
      }),
    )

    const unpublished = await main().findByText(
      /^Product A roadmap is unpublished\./,
    )
    expect(unpublished).toBeVisible()
    await expectOpeningFocus(() => noticeOf(unpublished))
    expect(main().getByText("Not published")).toBeVisible()
    expect((await repository.listRoadmaps())[0]?.published).toBe(false)
  })

  it("refuses to publish a roadmap the public site's update would fail on, naming each problem (S4)", async () => {
    const { user, repository } = await renderPage({
      syncFaults: { producta: ["short-colour", "no-horizon-column"] },
    })

    await choose(user, "Publish roadmap")

    const alert = await main().findByRole("alert")
    expect(
      within(alert).getByText("Couldn't publish Product A roadmap"),
    ).toBeVisible()
    expect(
      within(alert).getByText(
        "Publishing it would stop the public site updating. Fix the spreadsheet, then publish again.",
      ),
    ).toBeVisible()
    expect(
      within(alert).getByText("The “producta” tab has no Horizon column."),
    ).toBeVisible()
    expect(
      within(alert).getByText(
        "Its colour #abc has 3 digits. Write it with 6, like #aabbcc.",
      ),
    ).toBeVisible()
    expect(main().getByText("Not published")).toBeVisible()
    expect((await repository.listRoadmaps())[0]?.published).toBe(false)
  })

  it("offers Save and publish for a roadmap with unsaved edits, writing both (S5)", async () => {
    const { user, repository } = await renderPage()
    await editStatus(user)
    expect(main().getByText("1 change to save")).toBeVisible()

    await user.click(main().getByRole("button", { name: "Publish roadmap" }))
    const dialog = await screen.findByRole("alertdialog")
    expect(
      within(dialog).getByText(/Your unsaved change goes public with it\./),
    ).toBeVisible()
    // Listed as the publish dialog lists it (STY-047 S1).
    expect(
      within(dialog).getByRole("heading", { name: "What changes" }),
    ).toBeVisible()
    expect(
      within(dialog)
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent),
    ).toEqual(["Product detailsStatus"])
    await user.click(
      within(dialog).getByRole("button", { name: "Save and publish" }),
    )

    expect(
      await main().findByText(
        /^Changes saved and Product A roadmap published\./,
      ),
    ).toBeVisible()
    expect(main().queryByText(/change to save|unpublished change/)).toBeNull()
    expect((await repository.listRoadmaps())[0]).toMatchObject({
      published: true,
      statusLabel: { en: "Live", cy: "" },
    })
  })

  it("publishes nothing on a co-lead's conflicting change, its refusal at the foot taking focus, then opens the review (S6; STY-052 D21)", async () => {
    const { user, repository } = await renderPage()
    await editStatus(user)
    repository.coLead(([roadmap]) => {
      if (roadmap) roadmap.statusLabel = { en: "Alpha", cy: "" }
    })

    await choose(user, "Publish roadmap", "Save and publish")

    const refusal = await findRefusal()
    expect(refusal).toHaveTextContent(
      "Someone else has changed this roadmap too",
    )
    await expectOpeningFocus(() => refusal)
    expect(
      main().getByRole("button", { name: "Publish roadmap" }),
    ).toHaveAttribute("aria-disabled", "true")
    expect((await repository.listRoadmaps())[0]?.published).toBe(false)

    const review = await openConflictReview(user)
    await user.click(within(review).getByRole("button", { name: /^Keep mine/ }))
    await closeConflictReview(user, review)
    expect(
      main().getByRole("button", { name: "Publish roadmap" }),
    ).toHaveAttribute("aria-disabled", "false")
  })

  it("leaves pending edits pending on unpublishing, the step then reading Save changes (S7)", async () => {
    const { user, repository } = await renderPage({
      roadmaps: [{ ...draft, published: true }],
    })
    await editStatus(user)
    expect(main().getByText("1 unpublished change")).toBeVisible()

    await chooseFromMore(user, "Unpublish roadmap")
    const dialog = within(await screen.findByRole("alertdialog"))
    expect(
      dialog.getByText(/Your unpublished change stays, to save later\./),
    ).toBeVisible()
    // It stays pending, so the question lists nothing as changing.
    expect(dialog.queryByText("What changes")).toBeNull()
    expect(dialog.queryByRole("list")).toBeNull()
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Unpublish roadmap",
      }),
    )

    expect(await main().findByText("1 change to save")).toBeVisible()
    expect(main().getByRole("button", { name: "Save changes" })).toBeVisible()
    expect((await repository.listRoadmaps())[0]).toMatchObject({
      published: false,
      statusLabel: { en: "Beta", cy: "" },
    })
  })

  it("says a refused write changed nothing, keeping pending edits (S8)", async () => {
    const { user, repository } = await renderPage({
      write: { fails: "forbidden" },
    })
    await editStatus(user)

    await choose(user, "Publish roadmap", "Save and publish")

    const alert = await main().findByRole("alert")
    expect(
      within(alert).getByText("Couldn't publish Product A roadmap"),
    ).toBeVisible()
    expect(
      within(alert).getByText(/isn't allowed to change this roadmap/),
    ).toBeVisible()
    expect(
      within(alert).getByText("Your changes are kept in this tab."),
    ).toBeVisible()
    expect(main().getByText("Not published")).toBeVisible()
    expect(main().getByText("1 change to save")).toBeVisible()
    expect((await repository.listRoadmaps())[0]?.published).toBe(false)
  })

  it("holds the app when the answer is lost, until a Refresh reads the roadmap (S10, DEF-015 S2, S3)", async () => {
    const { user } = await renderPage({
      write: { lost: "reread-fails" },
    })

    await choose(user, "Publish roadmap")

    const hold = await expectWriteHold("This roadmap may have been published")
    expect(hold).toHaveAccessibleDescription(
      "The answer was lost. Refresh to check before you carry on.",
    )
    // The data source still can't be read.
    await user.click(within(hold).getByRole("button", { name: "Refresh" }))
    expect(
      await within(hold).findByText("Couldn't refresh your roadmaps"),
    ).toBeVisible()
  })

  it("speaks Welsh throughout (S9)", async () => {
    const { user } = await renderPage({
      language: "cy",
      syncFaults: { producta: ["short-colour"] },
    })

    await user.click(
      main().getByRole("button", { name: "Cyhoeddi'r map trywydd" }),
    )
    const dialog = await screen.findByRole("alertdialog", {
      name: "Cyhoeddi Product A roadmap?",
    })
    await user.click(
      within(dialog).getByRole("button", { name: "Cyhoeddi'r map trywydd" }),
    )

    const alert = await main().findByRole("alert")
    // The title has no Welsh: only it is marked English in the Welsh sentence (STY-098).
    const failed = within(alert).getByText(/^Doedd dim modd cyhoeddi/)
    expect(failed).toHaveTextContent(
      "Doedd dim modd cyhoeddi Product A roadmap",
    )
    expect(within(failed).getByText("Product A roadmap")).toHaveAttribute(
      "lang",
      "en",
    )
    expect(
      within(alert).getByText(
        "Mae gan ei liw #abc 3 digid. Ysgrifennwch ef gyda 6, fel #aabbcc.",
      ),
    ).toBeVisible()
  })
})

describe("publishing a roadmap the public would see with no items (STY-042 S3)", () => {
  /** Opens the dialog that "Publish roadmap" or "Unpublish roadmap" asks in. */
  async function ask(
    user: ReturnType<typeof userEvent.setup>,
    action = "Publish roadmap",
  ) {
    if (action === "Unpublish roadmap") {
      await chooseFromMore(user, action)
    } else {
      await user.click(screen.getByRole("button", { name: action }))
    }
    return screen.findByRole("alertdialog")
  }

  it("says so for a roadmap with no items, which can still be published", async () => {
    const { user, repository } = await renderPage({ items: [] })

    const dialog = await ask(user)
    expect(dialog).toHaveAccessibleDescription(
      `It shows on the public site after its next nightly update. ${NO_ITEMS_LINE}`,
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Publish roadmap" }),
    )

    expect(
      await main().findByText(/^Product A roadmap is published\./),
    ).toBeVisible()
    expect((await repository.listRoadmaps())[0]?.published).toBe(true)
  })

  it("says so with edits to save, which still go with it", async () => {
    const { user, repository } = await renderPage({ items: [] })
    await editStatus(user)

    const dialog = await ask(user)
    expect(dialog).toHaveAccessibleDescription(
      `It shows on the public site after its next nightly update. ${NO_ITEMS_LINE} Your unsaved change goes public with it.`,
    )
    await user.click(
      within(dialog).getByRole("button", { name: "Save and publish" }),
    )

    expect(
      await main().findByText(
        /^Changes saved and Product A roadmap published\./,
      ),
    ).toBeVisible()
    expect((await repository.listRoadmaps())[0]).toMatchObject({
      published: true,
      statusLabel: { en: "Live", cy: "" },
    })
  })

  it("says nothing of it once a pending move puts an item in a horizon", async () => {
    const { user } = await renderPage({ items: [unplaced] })
    await user.click(
      main().getByRole("button", { name: "Move Undecided work" }),
    )
    await user.click(await screen.findByRole("menuitem", { name: "Later" }))

    expect(await ask(user)).toHaveAccessibleDescription(
      "It shows on the public site after its next nightly update. Your unsaved change goes public with it.",
    )
  })

  it("never says so on Unpublish roadmap", async () => {
    const { user } = await renderPage({
      roadmaps: [{ ...draft, published: true }, other],
      items: [],
    })

    expect(await ask(user, "Unpublish roadmap")).toHaveAccessibleDescription(
      "It leaves the public site after its next nightly update.",
    )
  })

  it("says so in Welsh (S4)", async () => {
    const { user } = await renderPage({ items: [], language: "cy" })

    expect(
      await ask(user, "Cyhoeddi'r map trywydd"),
    ).toHaveAccessibleDescription(
      "Bydd yn ymddangos ar y wefan gyhoeddus ar ôl ei diweddariad nesaf dros nos. Bydd y wefan gyhoeddus yn ei ddangos heb eitemau.",
    )
  })
})

describe("publishing a roadmap, then moving to another tenant's with the same id (STY-142 S2)", () => {
  const [dhcw] = createTestApiSession().memberships
  if (!dhcw) throw new Error("No DHCW membership")
  const both = createTestApiSession({
    memberships: [dhcw, { ...dhcw, tenantSlug: "cwm-aur" }],
  })
  const cwmAurs = createTestRoadmap("producta", "Cwm Aur product", {
    published: false,
  })

  it("leaves the other tenant's page with no dialog and no notice of it, though it answers there", async () => {
    const user = userEvent.setup()
    const dhcwRepository = createInMemoryRoadmapRepository([draft], {
      producta: [item],
    })
    const { held, release, released } = holdCall(
      dhcwRepository.setRoadmapPublished.bind(dhcwRepository),
    )
    vi.spyOn(dhcwRepository, "setRoadmapPublished").mockImplementation(held)
    const cwmAurRepository = createInMemoryRoadmapRepository([cwmAurs], {
      producta: [item],
    })
    const { router, queryClient } = await renderWithProviders({
      authMode: "api",
      authState: apiConnected(both),
      path: "/cwm-aur/roadmaps/producta",
      repositoryFor: (tenantSlug) =>
        tenantSlug === "cwm-aur" ? cwmAurRepository : dhcwRepository,
    })
    await main().findByRole("heading", { level: 1, name: "Cwm Aur product" })
    await act(() =>
      router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId",
        params: { tenantSlug: "dhcw", roadmapId: "producta" },
      }),
    )
    await main().findByRole("heading", { level: 1, name: "Product A roadmap" })
    await user.click(main().getByRole("button", { name: "Publish roadmap" }))
    const dialog = await screen.findByRole("alertdialog")
    await user.click(
      within(dialog).getByRole("button", { name: "Publish roadmap" }),
    )
    await waitFor(() => {
      expect(held).toHaveBeenCalledOnce()
    })

    // Back to Cwm Aur's roadmap, read before, while the publish is under way.
    await act(() =>
      router.navigate({
        to: "/$tenantSlug/roadmaps/$roadmapId",
        params: { tenantSlug: "cwm-aur", roadmapId: "producta" },
      }),
    )
    await main().findByRole("heading", { level: 1, name: "Cwm Aur product" })
    expect(screen.queryByRole("alertdialog")).toBeNull()
    await act(async () => {
      release()
      await released
    })

    // Answered in DHCW, whose list now has it published.
    await waitFor(() => {
      expect(
        queryClient.getQueryData<readonly Roadmap[]>(
          roadmapKeysFor("dhcw").list(),
        )?.[0]?.published,
      ).toBe(true)
    })
    expect(main().queryByText(/is published/)).toBeNull()
    expect(main().getByText("Not published")).toBeVisible()
    expect(
      main().getByRole("button", { name: "Publish roadmap" }),
    ).toBeEnabled()
  })

  it("uses neutral timing copy for publish, unpublish and save-and-publish in API mode (DEF-058 S1)", async () => {
    const user = userEvent.setup()
    const repository = createInMemoryRoadmapRepository([draft, other], {
      producta: [item],
    })
    await renderWithProviders({
      authMode: "api",
      authState: apiConnected(),
      path: "/dhcw/roadmaps/producta",
      repository,
    })
    await main().findByRole("heading", { level: 1, name: "Product A roadmap" })

    // Publish roadmap
    await user.click(main().getByRole("button", { name: "Publish roadmap" }))
    const publishDialog = await screen.findByRole("alertdialog", {
      name: "Publish Product A roadmap?",
    })
    expect(
      within(publishDialog).getByText(
        "It shows on the public site after its next update.",
      ),
    ).toBeVisible()
    await user.click(
      within(publishDialog).getByRole("button", { name: "Publish roadmap" }),
    )
    expect(
      await main().findByText(
        "Product A roadmap is published. The public site shows it after its next update.",
      ),
    ).toBeVisible()

    // Unpublish roadmap
    await chooseFromMore(user, "Unpublish roadmap")
    const unpublishDialog = await screen.findByRole("alertdialog", {
      name: "Unpublish Product A roadmap?",
    })
    expect(
      within(unpublishDialog).getByText(
        "It leaves the public site after its next update.",
      ),
    ).toBeVisible()
    await user.click(
      within(unpublishDialog).getByRole("button", {
        name: "Unpublish roadmap",
      }),
    )
    expect(
      await main().findByText(
        "Product A roadmap is unpublished. It leaves the public site after its next update.",
      ),
    ).toBeVisible()

    // Save and publish with pending changes
    await editRoadmapText(user, "Status", "Live")
    await user.click(main().getByRole("button", { name: "Publish roadmap" }))
    const saveAndPublishDialog = await screen.findByRole("alertdialog", {
      name: "Publish Product A roadmap?",
    })
    expect(
      within(saveAndPublishDialog).getByText(
        "It shows on the public site after its next update. Your unsaved change goes public with it.",
      ),
    ).toBeVisible()
    await user.click(
      within(saveAndPublishDialog).getByRole("button", {
        name: "Save and publish",
      }),
    )
    expect(
      await main().findByText(
        "Changes saved and Product A roadmap published. The public site shows it after its next update.",
      ),
    ).toBeVisible()
  })
})
