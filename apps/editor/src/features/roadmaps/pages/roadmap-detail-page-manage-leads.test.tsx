import { act, screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { RoadmapAssignments } from "@/domain/assignments/roadmap-assignments"
import { AppError } from "@/lib/errors"

import { editItemText } from "../testing/item-dialog"
import { holdCall } from "../testing/held-call"
import {
  ADMIN,
  assignmentsOf,
  CARYS,
  FAILED,
  findLeadsLine,
  NIA,
  READ_ONLY,
  renderLeadsPage,
  RHYS,
  sessionWith,
  VIEWER,
  YOU,
} from "../testing/leads-page"
import { expectOpeningFocus } from "../testing/opening-focus"
import {
  chooseFromMore,
  main,
  moreButton,
  openMore,
} from "../testing/roadmap-page"

// STY-168 S2: the `Assigned leads` side panel on a roadmap's page (D4, D6, D7, D9, D10).

type User = Awaited<ReturnType<typeof renderLeadsPage>>["user"]

async function openPanel(user: User) {
  await findLeadsLine(/^Assigned leads:/)
  await chooseFromMore(user, /^Assigned leads \(\d+\)$/)
  return screen.findByRole("dialog", { name: "Assigned leads" })
}

/** The notice that the person unassigned themselves (`3C4`). */
function findLeftNotice() {
  return waitFor(() => {
    const notice = main()
      .getAllByRole("status")
      .find((each) => each.textContent.includes("no longer assigned"))
    if (!notice) throw new Error("No notice yet")
    return notice
  })
}

/** A read of the assignments held until `release` gives its answer. */
function heldRead() {
  let release: (answer: RoadmapAssignments) => void = () => undefined
  const answer = new Promise<RoadmapAssignments>((resolve) => {
    release = resolve
  })
  return {
    answer,
    release: (next: RoadmapAssignments) => {
      release(next)
    },
  }
}

function confirmQuestion() {
  return screen.findByRole("alertdialog")
}

describe("An Admin managing a roadmap's leads", () => {
  it("opens them from More, reading them again, and assigns an eligible member from a neutral choice", async () => {
    const reread = heldRead()
    const { user, listAssignments, assignLead } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [
        assignmentsOf([CARYS], [CARYS, NIA]),
        assignmentsOf([CARYS], [CARYS, NIA]),
        reread.answer,
      ],
    })
    await findLeadsLine("Assigned leads: Carys Evans")

    const panel = await openPanel(user)

    await waitFor(() => {
      expect(listAssignments).toHaveBeenCalledTimes(2)
    })
    const select = within(panel).getByRole("combobox", {
      name: /Assign a product lead/,
    })
    // Those already assigned are not offered; nothing is chosen at first.
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Choose a product lead", "Nia Williams"])
    const assign = within(panel).getByRole("button", { name: "Assign" })
    expect(assign).toHaveAttribute("aria-disabled", "true")
    // A polite live region, there before the change, so its confirmation is heard.
    const status = within(panel).getByRole("status")
    expect(status).toBeEmptyDOMElement()

    await user.selectOptions(select, "Nia Williams")
    await user.click(assign)

    expect(assignLead).toHaveBeenCalledWith(
      expect.objectContaining({ id: "producta" }),
      NIA.personId,
    )
    await waitFor(() => {
      expect(status).toHaveTextContent("Nia Williams is now an assigned lead.")
    })
    expect(assign).toHaveFocus()

    // Read again, the last candidate assigned, the form gives way, and focus goes to
    // what came of the change.
    await act(async () => {
      reread.release(assignmentsOf([CARYS, NIA], [CARYS, NIA]))
      await reread.answer
    })
    await within(panel).findByRole("heading", {
      name: "Who can edit this roadmap (2)",
    })
    expect(status.parentElement).toHaveFocus()
    expect(
      within(panel).getByText("Every product lead is already assigned."),
    ).toBeInTheDocument()
  })

  it("unassigns another lead once asked, saying what it ends and who stays, and keeps the panel open", async () => {
    const reread = heldRead()
    const { user, unassignLead } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [
        assignmentsOf([CARYS, RHYS], [CARYS, RHYS]),
        assignmentsOf([CARYS, RHYS], [CARYS, RHYS]),
        reread.answer,
      ],
    })
    const panel = await openPanel(user)

    await user.click(
      await within(panel).findByRole("button", {
        name: "Unassign Rhys Pritchard",
      }),
    )
    const question = await confirmQuestion()
    expect(question).toHaveTextContent(
      "Unassign Rhys Pritchard from Product A roadmap?",
    )
    expect(question).toHaveTextContent(
      "They'll lose edit access to this roadmap straight away, and any saved private edits they have on it will be permanently deleted.",
    )
    expect(question).toHaveTextContent(
      "Carys Evans will remain an assigned lead.",
    )
    expect(question).toHaveTextContent(
      "You can assign Rhys Pritchard again at any time.",
    )
    await expectOpeningFocus(() =>
      within(question).getByRole("button", { name: "Cancel" }),
    )

    // The panel's live region stays exposed behind the question, to be heard after it.
    const status = within(panel).getByRole("status")
    expect(status.closest("[aria-hidden='true']")).toBeNull()

    await user.click(
      within(question).getByRole("button", { name: "Unassign Rhys Pritchard" }),
    )

    expect(unassignLead).toHaveBeenCalledWith(
      expect.objectContaining({ id: "producta" }),
      RHYS.personId,
    )
    await waitFor(() => {
      expect(status).toHaveTextContent(
        "Rhys Pritchard is no longer an assigned lead.",
      )
    })
    expect(screen.queryByRole("alertdialog")).toBeNull()
    expect(
      screen.getByRole("dialog", { name: "Assigned leads" }),
    ).toBeInTheDocument()

    // Read again, the lead's row and its control go, and focus goes to what came of it.
    await act(async () => {
      reread.release(assignmentsOf([CARYS], [CARYS, RHYS]))
      await reread.answer
    })
    await waitFor(() => {
      expect(
        within(panel).queryByRole("button", {
          name: "Unassign Rhys Pritchard",
        }),
      ).toBeNull()
    })
    expect(status.parentElement).toHaveFocus()
  })

  it("says no one will lead the roadmap when unassigning its last lead", async () => {
    const { user } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([CARYS], [CARYS])],
    })
    const panel = await openPanel(user)

    await user.click(
      await within(panel).findByRole("button", {
        name: "Unassign Carys Evans",
      }),
    )

    expect(await confirmQuestion()).toHaveTextContent(
      "No product leads will be assigned — only admins will be able to edit this roadmap until a lead is assigned.",
    )
  })

  it("says when no one leads the roadmap, and when no one may be assigned", async () => {
    const { user } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([], [])],
    })
    await findLeadsLine("Assigned leads: None")

    const panel = await openPanel(user)

    expect(
      within(panel).getByText(
        "No product leads are assigned to this roadmap yet.",
      ),
    ).toBeInTheDocument()
    expect(
      within(panel).getByText("There are no product leads to assign yet."),
    ).toBeInTheDocument()
    expect(within(panel).queryByRole("combobox")).toBeNull()
  })

  it("names a member who may no longer be assigned", async () => {
    const { user } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([], [NIA])],
      writes: {
        assignLead: () => Promise.resolve({ status: "not-eligible" }),
      },
    })
    const panel = await openPanel(user)

    await user.selectOptions(
      within(panel).getByRole("combobox"),
      "Nia Williams",
    )
    await user.click(within(panel).getByRole("button", { name: "Assign" }))

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "Nia Williams can no longer be assigned. The list of product leads is up to date now.",
    )
  })

  it("drops a choice another change has since assigned, assigning no one (D10)", async () => {
    const { user, queryClient, listAssignments, assignLead } =
      await renderLeadsPage({
        permissions: ADMIN,
        answers: [
          assignmentsOf([CARYS], [CARYS, NIA, RHYS]),
          assignmentsOf([CARYS], [CARYS, NIA, RHYS]),
          assignmentsOf([CARYS, NIA], [CARYS, NIA, RHYS]),
        ],
      })
    const panel = await openPanel(user)
    await waitFor(() => {
      expect(listAssignments).toHaveBeenCalledTimes(2)
    })
    const select = within(panel).getByRole("combobox")
    await user.selectOptions(select, "Nia Williams")

    // Another admin assigned Nia meanwhile, as the next read says.
    await act(() => queryClient.invalidateQueries())
    await within(panel).findByRole("heading", {
      name: "Who can edit this roadmap (2)",
    })

    expect(select).toHaveValue("")
    const assign = within(panel).getByRole("button", { name: "Assign" })
    expect(assign).toHaveAttribute("aria-disabled", "true")
    await user.click(assign)
    expect(assignLead).not.toHaveBeenCalled()
  })

  it("says in the panel when the leads it opened with couldn't be read again, keeping them (S4)", async () => {
    const { user } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([CARYS], [CARYS, NIA]), ...FAILED],
    })
    await findLeadsLine("Assigned leads: Carys Evans")

    const panel = await openPanel(user)

    expect(
      await within(panel).findByText("Couldn't load the assigned leads"),
    ).toBeInTheDocument()
    expect(
      within(panel).getByRole("heading", {
        name: "Who can edit this roadmap (1)",
      }),
    ).toBeInTheDocument()
    expect(within(panel).getByText("Carys Evans")).toBeInTheDocument()
  })

  it("claims no count of leads it couldn't read (S4, D9)", async () => {
    const { user } = await renderLeadsPage({
      permissions: ADMIN,
      answers: FAILED,
    })
    await main().findByText("Couldn't load the assigned leads")

    await chooseFromMore(user, /^Assigned leads/)
    const panel = await screen.findByRole("dialog", { name: "Assigned leads" })

    expect(
      within(panel).getByRole("heading", { name: "Who can edit this roadmap" }),
    ).toBeInTheDocument()
    expect(
      within(panel).getByText("Couldn't load the assigned leads"),
    ).toBeInTheDocument()
  })

  it("checks the session when the roadmap or the lead is gone, saying so in the panel (D6)", async () => {
    const { user, authClient } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([CARYS], [CARYS])],
      writes: {
        unassignLead: () => Promise.resolve({ status: "not-found" }),
      },
    })
    const panel = await openPanel(user)

    await user.click(
      within(panel).getByRole("button", { name: "Unassign Carys Evans" }),
    )
    await user.click(
      within(await confirmQuestion()).getByRole("button", {
        name: "Unassign Carys Evans",
      }),
    )

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "That change couldn't be made",
    )
    expect(
      authClient.mode === "api" && authClient.refreshSession,
    ).toHaveBeenCalled()
  })

  it("checks the session after a refusal for permission, saying so in the panel (D6)", async () => {
    const { user, authClient } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([], [NIA])],
      writes: { assignLead: () => Promise.reject(new AppError("forbidden")) },
    })
    const panel = await openPanel(user)

    await user.selectOptions(
      within(panel).getByRole("combobox"),
      "Nia Williams",
    )
    await user.click(within(panel).getByRole("button", { name: "Assign" }))

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "Your role doesn't let you change this roadmap's leads. Ask an admin for access.",
    )
    expect(
      authClient.mode === "api" && authClient.refreshSession,
    ).toHaveBeenCalled()
  })

  it("closes nothing while a change is being made", async () => {
    const pending = holdCall(() =>
      Promise.resolve({ status: "assigned" as const }),
    )
    const { user } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([], [NIA])],
      writes: { assignLead: pending.held },
    })
    const panel = await openPanel(user)
    await user.selectOptions(
      within(panel).getByRole("combobox"),
      "Nia Williams",
    )
    await user.click(within(panel).getByRole("button", { name: "Assign" }))

    await user.keyboard("{Escape}")

    expect(panel).toBeInTheDocument()
    expect(within(panel).getByRole("button", { name: "Done" })).toBeDisabled()
    expect(within(panel).getByRole("button", { name: "Close" })).toBeDisabled()
    pending.release()
    await within(panel).findByRole("status")
    expect(within(panel).getByRole("button", { name: "Done" })).toBeEnabled()
  })

  it("lets the session end on a 401, saying so in the panel (ADR-018)", async () => {
    const { user } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([], [NIA])],
      writes: {
        assignLead: () => Promise.reject(new AppError("unauthenticated")),
      },
    })
    const panel = await openPanel(user)
    await user.selectOptions(
      within(panel).getByRole("combobox"),
      "Nia Williams",
    )
    await user.click(within(panel).getByRole("button", { name: "Assign" }))

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "Your session has expired. Reconnect, then try again.",
    )
    expect(
      await screen.findByText("Your session has expired"),
    ).toBeInTheDocument()
  })

  it("closes, and stays closed, once the API no longer tells who may be assigned (D9)", async () => {
    const { user, authClient } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([CARYS], [CARYS]), assignmentsOf([CARYS], null)],
    })
    await findLeadsLine("Assigned leads: Carys Evans")

    // The panel's own read again finds it so.
    await chooseFromMore(user, "Assigned leads (1)")

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(
      authClient.mode === "api" && authClient.refreshSession,
    ).toHaveBeenCalled()
    const menu = await openMore(user)
    expect(
      within(menu).queryByRole("menuitem", { name: /Assigned leads/ }),
    ).toBeNull()
  })

  it("closes with Escape, returning focus to More", async () => {
    const { user } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [assignmentsOf([CARYS], [CARYS])],
    })
    const panel = await openPanel(user)
    await waitFor(() => {
      expect(panel).toContainElement(document.activeElement as HTMLElement)
    })

    await user.keyboard("{Escape}")

    await waitFor(() => {
      expect(moreButton()).toHaveFocus()
    })
  })

  it("keeps an Admin's private edits when they unassign themselves from a stale lead list (STY-198 S3)", async () => {
    const { user, unassignLead } = await renderLeadsPage({
      permissions: ADMIN,
      answers: [
        assignmentsOf([YOU, CARYS], [YOU, CARYS]),
        assignmentsOf([YOU, CARYS], [YOU, CARYS]),
        assignmentsOf([CARYS], [CARYS]),
      ],
    })
    await main().findByRole("heading", { level: 3, name: "First now" })
    await editItemText(user, "First now", "Title", "Admin edit kept")

    const panel = await openPanel(user)
    await user.click(
      within(panel).getByRole("button", { name: "Unassign myself" }),
    )
    const question = await confirmQuestion()
    expect(question).toHaveTextContent(
      "You'll still be able to edit this roadmap as an admin, and your private edits won't be deleted.",
    )
    expect(question).not.toHaveTextContent(/permanently deleted|discards/)

    await user.click(
      within(question).getByRole("button", { name: "Unassign myself" }),
    )

    expect(unassignLead).toHaveBeenCalledWith(
      expect.objectContaining({ id: "producta" }),
      YOU.personId,
    )
    const notice = await findLeftNotice()
    expect(notice).toHaveTextContent(
      "You're no longer assigned to Product A roadmap",
    )
    expect(notice).not.toHaveTextContent(/deleted|discarded|view only/i)
    expect(main().getAllByText("Admin edit kept")).not.toHaveLength(0)
  })
})

describe("A lead managing the roadmap they lead", () => {
  it("may add a co-lead and unassign only themselves", async () => {
    const { user } = await renderLeadsPage({
      answers: [assignmentsOf([YOU, CARYS], [YOU, CARYS, NIA])],
    })

    const panel = await openPanel(user)

    expect(
      within(panel).getByRole("combobox", { name: /Add a co-lead/ }),
    ).toBeInTheDocument()
    expect(
      within(panel).getByRole("button", { name: "Add co-lead" }),
    ).toHaveAttribute("aria-disabled", "true")
    expect(
      within(panel).getByRole("button", { name: "Unassign myself" }),
    ).toBeInTheDocument()
    expect(within(panel).getByText("Co-lead")).toBeInTheDocument()
    expect(
      within(panel).queryByRole("button", { name: /Unassign Carys/ }),
    ).toBeNull()
    expect(
      within(panel).getByText(
        "Admins can also edit every roadmap without being assigned.",
      ),
    ).toBeInTheDocument()
  })

  it("discards their pending edits once unassigned, closing both dialogs and saying so (D2, D7)", async () => {
    const { user, unassignLead, roadmapRepository } = await renderLeadsPage({
      answers: [
        assignmentsOf([YOU], [YOU]),
        assignmentsOf([YOU], [YOU]),
        assignmentsOf([], [YOU]),
      ],
    })
    await main().findByRole("heading", { level: 3, name: "First now" })
    await editItemText(user, "First now", "Title", "My title")
    const panel = await openPanel(user)
    await user.click(
      within(panel).getByRole("button", { name: "Unassign myself" }),
    )
    const question = await confirmQuestion()
    expect(question).toHaveTextContent(
      "Unassign yourself from Product A roadmap?",
    )
    expect(question).toHaveTextContent(
      "You'll lose edit access to this roadmap straight away, and any saved private edits you have on it will be permanently deleted.",
    )
    expect(question).toHaveTextContent(
      "You have 1 private edit on this roadmap. Unassigning yourself permanently deletes it, and this can't be undone.",
    )
    expect(question).toHaveTextContent(
      "No product leads will be assigned — only admins will be able to edit this roadmap until a lead is assigned.",
    )
    roadmapRepository.coLead((roadmaps) => {
      for (const roadmap of roadmaps) Object.assign(roadmap, READ_ONLY)
    })

    await user.click(
      within(question).getByRole("button", {
        name: "Discard and unassign myself",
      }),
    )

    expect(unassignLead).toHaveBeenCalledWith(
      expect.objectContaining({ id: "producta" }),
      YOU.personId,
    )
    const notice = await findLeftNotice()
    await waitFor(() => {
      expect(notice).toHaveFocus()
    })
    expect(notice).toHaveTextContent(
      "You're no longer assigned to Product A roadmap",
    )
    expect(notice).toHaveTextContent(
      "Your private edits were permanently deleted and this page is now view only.",
    )
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.queryByRole("alertdialog")).toBeNull()
    expect(main().queryByText("My title")).toBeNull()
    expect(main().queryByText("Changed")).toBeNull()
    await findLeadsLine(/^View only — no product leads are assigned yet\./)

    await user.click(
      within(notice).getByRole("button", { name: "Dismiss message" }),
    )
    expect(notice).not.toBeInTheDocument()
  })

  it("names those who stay, and says only that the page is now view only when nothing was pending", async () => {
    const { user, roadmapRepository } = await renderLeadsPage({
      answers: [
        assignmentsOf([YOU, CARYS], [YOU, CARYS]),
        assignmentsOf([YOU, CARYS], [YOU, CARYS]),
        assignmentsOf([CARYS], [YOU, CARYS]),
      ],
    })
    const panel = await openPanel(user)
    await user.click(
      within(panel).getByRole("button", { name: "Unassign myself" }),
    )
    const question = await confirmQuestion()
    expect(question).toHaveTextContent(
      "Carys Evans will remain an assigned lead.",
    )
    expect(question).not.toHaveTextContent(/unpublished/)
    roadmapRepository.coLead((roadmaps) => {
      for (const roadmap of roadmaps) Object.assign(roadmap, READ_ONLY)
    })

    await user.click(
      within(question).getByRole("button", { name: "Unassign myself" }),
    )

    expect(await findLeftNotice()).toHaveTextContent(
      "This page is now view only.",
    )
    await findLeadsLine(
      "View only — led by Carys Evans. Ask Carys Evans or an admin if you need edit access.",
    )
  })

  it("keeps their pending edits when the unassignment is unconfirmed (D6)", async () => {
    const { user } = await renderLeadsPage({
      answers: [assignmentsOf([YOU], [YOU])],
      writes: {
        unassignLead: () => Promise.resolve({ status: "unconfirmed" }),
      },
    })
    await main().findByRole("heading", { level: 3, name: "First now" })
    await editItemText(user, "First now", "Title", "My title")
    const panel = await openPanel(user)
    await user.click(
      within(panel).getByRole("button", { name: "Unassign myself" }),
    )
    await user.click(
      within(await confirmQuestion()).getByRole("button", {
        name: "Discard and unassign myself",
      }),
    )

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "We couldn't confirm the change. Check the leads before trying again.",
    )
    // Behind the panel, still pending.
    expect(
      within(screen.getByRole("main", { hidden: true })).getAllByText(
        "My title",
      ),
    ).not.toHaveLength(0)
  })

  it("says they left, keeping their pending edits, once the leads read after an unconfirmed unassignment no longer name them (D6)", async () => {
    const { user } = await renderLeadsPage({
      answers: [
        assignmentsOf([YOU, CARYS], [YOU, CARYS]),
        assignmentsOf([YOU, CARYS], [YOU, CARYS]),
        assignmentsOf([CARYS], [YOU, CARYS]),
      ],
      writes: {
        unassignLead: () => Promise.resolve({ status: "unconfirmed" }),
      },
    })
    await main().findByRole("heading", { level: 3, name: "First now" })
    await editItemText(user, "First now", "Title", "My title")
    const panel = await openPanel(user)
    await user.click(
      within(panel).getByRole("button", { name: "Unassign myself" }),
    )
    await user.click(
      within(await confirmQuestion()).getByRole("button", {
        name: "Discard and unassign myself",
      }),
    )

    const notice = await findLeftNotice()
    expect(notice).toHaveTextContent(
      "You're no longer assigned to Product A roadmap",
    )
    expect(screen.queryByRole("dialog")).toBeNull()
    // Not confirmed, so still pending.
    expect(main().getAllByText("My title")).not.toHaveLength(0)
  })

  it("can't unassign themselves while a publish of their changes is under way (D7)", async () => {
    const { user, heldState } = await renderLeadsPage({
      answers: [assignmentsOf([YOU], [YOU])],
    })
    await main().findByRole("heading", { level: 3, name: "First now" })
    await editItemText(user, "First now", "Title", "My title")
    // As a publish in this tab marks it, which its own question otherwise hides.
    act(() => {
      heldState.pendingChanges.storeFor("dhcw").startPublish("producta")
    })

    const panel = await openPanel(user)

    const unassign = within(panel).getByRole("button", {
      name: "Unassign myself",
    })
    expect(unassign).toHaveAttribute("aria-disabled", "true")
    expect(unassign).toHaveAccessibleDescription(
      "You can unassign yourself once publishing has finished.",
    )
    await user.click(unassign)
    expect(screen.queryByRole("alertdialog")).toBeNull()
  })

  it("shows what the public site names as product lead, and hands over to Edit product details", async () => {
    const { user } = await renderLeadsPage({
      answers: [assignmentsOf([YOU], [YOU])],
    })
    const panel = await openPanel(user)
    expect(
      within(panel).getByText("Public product lead: Citizen Services team"),
    ).toBeInTheDocument()

    await user.click(
      within(panel).getByRole("button", { name: "Edit product details" }),
    )

    const dialog = await screen.findByRole("dialog", {
      name: /Edit product details/,
    })
    expect(screen.queryByRole("dialog", { name: "Assigned leads" })).toBeNull()
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }))
    await waitFor(() => {
      expect(moreButton()).toHaveFocus()
    })
  })

  it("speaks Welsh", async () => {
    const { user } = await renderLeadsPage({
      language: "cy",
      answers: [assignmentsOf([YOU, CARYS], [YOU, CARYS])],
    })
    await findLeadsLine(/^Arweinwyr penodedig:/)
    await user.click(main().getByRole("button", { name: "Mwy" }))
    const menu = await screen.findByRole("menu")
    await user.click(
      within(menu).getByRole("menuitem", { name: "Arweinwyr penodedig (2)" }),
    )

    const panel = await screen.findByRole("dialog", {
      name: "Arweinwyr penodedig",
    })
    expect(
      within(panel).getByRole("heading", {
        name: "Pwy sy'n gallu golygu'r map trywydd hwn (2)",
      }),
    ).toBeInTheDocument()
    await user.click(
      within(panel).getByRole("button", { name: "Dad-neilltuo fy hun" }),
    )
    expect(await confirmQuestion()).toHaveTextContent(
      "Bydd Carys Evans yn aros yn arweinydd penodedig.",
    )
  })
})

describe("Who has no way to manage the leads (S2)", () => {
  it.each([
    ["a Viewer", VIEWER],
    ["a Product Lead who doesn't lead the roadmap", undefined],
  ] as const)(
    "offers %s no way to manage the leads",
    async (_who, permissions) => {
      await renderLeadsPage({
        rights: READ_ONLY,
        ...(permissions ? { authState: sessionWith(permissions) } : {}),
        answers: [assignmentsOf([CARYS], null)],
      })
      await findLeadsLine(/^View only/)

      expect(main().queryByRole("button", { name: "More" })).toBeNull()
      expect(
        within(
          main().getByRole("group", { name: "Assigned leads" }),
        ).queryByRole("button"),
      ).toBeNull()
    },
  )
})
