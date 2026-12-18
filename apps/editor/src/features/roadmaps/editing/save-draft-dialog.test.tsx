import { fireEvent, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"

import {
  apiConnected,
  createTestApiSession,
} from "@/domain/auth/testing/test-api-session"
import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { renderInScope } from "@/test/render-with-providers"

import { SaveDraftDialog } from "./save-draft-dialog"

const ONE_CHANGE = {
  ...NO_CHANGES,
  roadmap: { title: { base: "Old", value: "New" } },
}

function ControlledSaveDraftDialog({
  onConfirm,
}: {
  readonly onConfirm: () => void
}) {
  const [note, setNote] = useState("")
  const [markUpdated, setMarkUpdated] = useState(false)
  return (
    <SaveDraftDialog
      open
      changes={ONE_CHANGE}
      roadmapPublished
      publishedAt="2026-12-10T09:00:00Z"
      publishing={false}
      note={note}
      onNoteChange={setNote}
      markUpdated={markUpdated}
      onMarkUpdatedChange={setMarkUpdated}
      notice={() => null}
      returnTo={() => null}
      onConfirm={onConfirm}
      onCancel={vi.fn()}
    />
  )
}

describe("SaveDraftDialog (STY-187 D10)", () => {
  it("names the workspace tenant via ContentText, counts trimmed code points without maxLength clipping, blocks over-limit submit and focuses the textarea", async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    await renderInScope(<ControlledSaveDraftDialog onConfirm={onConfirm} />, {
      scope: "dhcw",
      authMode: "api",
      authState: apiConnected(createTestApiSession()),
    })

    const dialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(dialog).toHaveTextContent(
      "Everyone in Digital Health and Care Wales, including Viewers, can read this note.",
    )

    const noteField = within(dialog).getByLabelText(
      "Note for version history (optional)",
    )
    expect(noteField).not.toHaveAttribute("maxlength")
    const counter = within(dialog).getByText("0 / 1,000 characters")
    expect(counter).not.toHaveAttribute("aria-live")
    expect(noteField.getAttribute("aria-describedby")).toContain(counter.id)

    // Padded 1,000 code points trims to 1,000 and stays valid.
    fireEvent.change(noteField, {
      target: { value: `  ${"a".repeat(1000)}  ` },
    })
    expect(
      within(dialog).getByText("1,000 / 1,000 characters"),
    ).toBeInTheDocument()
    expect(noteField).not.toHaveAttribute("aria-invalid")

    // 1,001 code points fails validation, announces politely, blocks submit, and focuses textarea.
    fireEvent.change(noteField, { target: { value: "a".repeat(1001) } })
    expect(
      within(dialog).getByText("1,001 / 1,000 characters"),
    ).toBeInTheDocument()
    expect(noteField).toHaveAttribute("aria-invalid", "true")
    const fieldError = within(dialog).getByText("Use 1,000 characters or fewer")
    expect(fieldError).toBeInTheDocument()
    expect(noteField.getAttribute("aria-describedby")).toContain(fieldError.id)
    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "Note is too long: 1,001 of 1,000 characters.",
    )

    const submitButton = within(dialog).getByRole("button", {
      name: "Save to shared draft",
    })
    await user.click(submitButton)
    expect(onConfirm).not.toHaveBeenCalled()
    expect(noteField).toHaveFocus()

    // Bringing the note back to 1,000 characters allows submit.
    fireEvent.change(noteField, { target: { value: "a".repeat(1000) } })
    await user.click(submitButton)
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it("falls back to generic organisation wording when no workspace tenant is active", async () => {
    await renderInScope(
      <SaveDraftDialog
        open
        changes={ONE_CHANGE}
        roadmapPublished={false}
        publishing={false}
        note=""
        onNoteChange={vi.fn()}
        markUpdated={false}
        onMarkUpdatedChange={vi.fn()}
        notice={() => null}
        returnTo={() => null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
      { authMode: "sheets" },
    )

    const dialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(dialog).toHaveTextContent(
      "Everyone in your organisation, including Viewers, can read this note.",
    )
  })
})
