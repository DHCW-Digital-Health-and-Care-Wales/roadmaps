import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createRef } from "react"
import { describe, expect, it, vi } from "vitest"

import { renderInScope } from "@/test/render-with-providers"

import { PrivateEditsBar, type PrivateEditsStatus } from "./private-edits-bar"

const SYNCED: PrivateEditsStatus = {
  phase: "synced",
  updatedAt: null,
  version: "v2",
}

describe("PrivateEditsBar", () => {
  it("renders Save to shared draft with its split-button menu when publishing is allowed", async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    const onSaveAndPublish = vi.fn()
    const onDiscard = vi.fn()
    const saveButton = createRef<HTMLButtonElement>()
    const moreButton = createRef<HTMLButtonElement>()
    const discardButton = createRef<HTMLButtonElement>()

    await renderInScope(
      <PrivateEditsBar
        count={2}
        status={SYNCED}
        saveButton={saveButton}
        moreButton={moreButton}
        discardButton={discardButton}
        saveHeld={false}
        saving={false}
        discardHeld={false}
        onSave={onSave}
        onSaveAndPublish={onSaveAndPublish}
        onDiscard={onDiscard}
      />,
    )

    expect(screen.getByRole("status")).toHaveTextContent("2 private edits")
    expect(screen.getByText("Saved privately")).toBeInTheDocument()
    expect(
      screen.getByRole("group", { name: "Save options" }),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole("button", { name: "Save to shared draft" }),
    )
    expect(onSave).toHaveBeenCalledWith(saveButton.current)

    await user.click(screen.getByRole("button", { name: "More save options" }))
    await user.click(
      await screen.findByRole("menuitem", { name: "Save and publish…" }),
    )
    await waitFor(() => {
      expect(onSaveAndPublish).toHaveBeenCalledWith(moreButton.current)
    })

    await user.click(
      screen.getByRole("button", { name: "Discard private edits" }),
    )
    expect(onDiscard).toHaveBeenCalledTimes(1)
  })

  it("collapses to a plain Save to shared draft button with no group when publishing is not allowed", async () => {
    await renderInScope(
      <PrivateEditsBar
        count={1}
        status={SYNCED}
        saveButton={createRef()}
        moreButton={createRef()}
        discardButton={createRef()}
        saveHeld={false}
        saving={false}
        discardHeld={false}
        onSave={vi.fn()}
        onSaveAndPublish={null}
        onDiscard={vi.fn()}
      />,
    )

    expect(screen.queryByRole("group")).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "More save options" }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Save to shared draft" }),
    ).toBeInTheDocument()
  })

  it("holds both Save to shared draft and the caret aria-disabled under the same saveHeld condition", async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    const onSaveAndPublish = vi.fn()

    await renderInScope(
      <PrivateEditsBar
        count={1}
        status={{ phase: "sync-failed", updatedAt: null, version: "v1" }}
        saveButton={createRef()}
        moreButton={createRef()}
        discardButton={createRef()}
        saveHeld
        saving={false}
        discardHeld={false}
        onSave={onSave}
        onSaveAndPublish={onSaveAndPublish}
        onDiscard={vi.fn()}
      />,
    )

    expect(screen.getByText("Not synced")).toBeInTheDocument()
    const primary = screen.getByRole("button", { name: "Save to shared draft" })
    const caret = screen.getByRole("button", { name: "More save options" })
    expect(primary).toHaveAttribute("aria-disabled", "true")
    expect(caret).toHaveAttribute("aria-disabled", "true")

    await user.click(primary)
    await user.click(caret)
    expect(onSave).not.toHaveBeenCalled()
    expect(onSaveAndPublish).not.toHaveBeenCalled()
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument()
  })

  it("shows only Discard when edit access has been lost", async () => {
    await renderInScope(
      <PrivateEditsBar
        count={1}
        status={{ phase: "forbidden", updatedAt: null, version: null }}
        saveButton={createRef()}
        moreButton={createRef()}
        discardButton={createRef()}
        saveHeld
        saving={false}
        discardHeld={false}
        onSave={null}
        onSaveAndPublish={null}
        onDiscard={vi.fn()}
      />,
    )

    expect(screen.getByText("In this tab only")).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Save to shared draft" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "More save options" }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Discard private edits" }),
    ).toBeInTheDocument()
  })

  it("renders Welsh copy for the split button and discard controls", async () => {
    const user = userEvent.setup()
    await renderInScope(
      <PrivateEditsBar
        count={2}
        status={SYNCED}
        saveButton={createRef()}
        moreButton={createRef()}
        discardButton={createRef()}
        saveHeld={false}
        saving={false}
        discardHeld={false}
        onSave={vi.fn()}
        onSaveAndPublish={vi.fn()}
        onDiscard={vi.fn()}
      />,
      { language: "cy" },
    )

    expect(screen.getByRole("status")).toHaveTextContent("2 olygiad preifat")
    expect(
      screen.getByRole("group", { name: "Dewisiadau cadw" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Cadw i'r drafft a rennir" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Gwaredu golygiadau preifat" }),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole("button", { name: "Rhagor o ddewisiadau cadw" }),
    )
    expect(
      await screen.findByRole("menuitem", { name: "Cadw a chyhoeddi…" }),
    ).toBeInTheDocument()
  })
})
