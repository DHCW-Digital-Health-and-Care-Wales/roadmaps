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

import { SaveDraftDialog, type SaveDraftStep } from "./save-draft-dialog"

const ONE_CHANGE = {
  ...NO_CHANGES,
  roadmap: { title: { base: "Old", value: "New" } },
}

const TITLE = { en: "NHS Wales App", cy: "Ap GIG Cymru" }

function ControlledSaveDraftDialog({
  initialStep = "draft",
  initialEnteredFromDraft = false,
  canPublish = true,
  noItems = false,
  onConfirm,
  onCancel = vi.fn(),
}: {
  readonly initialStep?: SaveDraftStep
  readonly initialEnteredFromDraft?: boolean
  readonly canPublish?: boolean
  readonly noItems?: boolean
  readonly onConfirm: (step: SaveDraftStep) => void
  readonly onCancel?: () => void
}) {
  const [step, setStep] = useState<SaveDraftStep>(initialStep)
  const [enteredFromDraft, setEnteredFromDraft] = useState(
    initialEnteredFromDraft,
  )
  const [note, setNote] = useState("")
  const [markUpdated, setMarkUpdated] = useState(false)
  return (
    <SaveDraftDialog
      open
      step={step}
      enteredFromDraft={enteredFromDraft}
      title={TITLE}
      canPublish={canPublish}
      noItems={noItems}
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
      onStepChange={(next) => {
        setStep(next)
        setEnteredFromDraft(next === "publish")
      }}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}

describe("SaveDraftDialog (STY-187 D10, STY-217 S1 & D2)", () => {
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
    expect(onConfirm).toHaveBeenCalledWith("draft")
  })

  it("falls back to generic organisation wording when no workspace tenant is active", async () => {
    await renderInScope(
      <SaveDraftDialog
        open
        step="draft"
        enteredFromDraft={false}
        title={TITLE}
        canPublish={false}
        noItems={false}
        changes={ONE_CHANGE}
        roadmapPublished={false}
        publishing={false}
        note=""
        onNoteChange={vi.fn()}
        markUpdated={false}
        onMarkUpdatedChange={vi.fn()}
        notice={() => null}
        returnTo={() => null}
        onStepChange={vi.fn()}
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
    expect(
      within(dialog).queryByRole("button", { name: "Save and publish…" }),
    ).not.toBeInTheDocument()
  })

  it("transitions 2A1 -> 2A2 in place, preserves note & tick, moves focus to Step 2 title and returns to Save and publish… on Back", async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    await renderInScope(
      <ControlledSaveDraftDialog noItems onConfirm={onConfirm} />,
      {
        scope: "dhcw",
        authMode: "api",
        authState: apiConnected(createTestApiSession()),
      },
    )

    const step1 = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    await user.type(
      within(step1).getByLabelText("Note for version history (optional)"),
      "Q1 board sign-off",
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
    const step2Title = within(step2).getByRole("heading", {
      name: "Save and publish NHS Wales App?",
    })
    expect(step2Title).toHaveFocus()
    expect(step2).toHaveTextContent(
      /merges your private edits with the current shared draft, including any non-overlapping changes co-leads saved in the meantime/i,
    )
    expect(step2).toHaveTextContent(
      "The public site will show it with no items.",
    )
    expect(
      within(step2).getByLabelText("Note for version history (optional)"),
    ).toHaveValue("Q1 board sign-off")
    expect(
      within(step2).getByRole("checkbox", { name: "Mark as updated today" }),
    ).toBeChecked()

    // Back returns to 2A1 with focus on "Save and publish…" and inputs preserved.
    await user.click(within(step2).getByRole("button", { name: "Back" }))
    const backToStep1 = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(backToStep1).getByRole("button", { name: "Save and publish…" }),
    ).toHaveFocus()
    expect(
      within(backToStep1).getByLabelText("Note for version history (optional)"),
    ).toHaveValue("Q1 board sign-off")

    // Re-enter Step 2 and confirm atomic save-and-publish.
    await user.click(
      within(backToStep1).getByRole("button", { name: "Save and publish…" }),
    )
    await user.click(
      within(step2).getByRole("button", { name: "Save and publish" }),
    )
    expect(onConfirm).toHaveBeenCalledWith("publish")
  })

  it("omits Back when opened directly in Step 2 (2A2) and lets Escape close the whole dialog", async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    await renderInScope(
      <ControlledSaveDraftDialog
        initialStep="publish"
        initialEnteredFromDraft={false}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
      {
        scope: "dhcw",
        authMode: "api",
        authState: apiConnected(createTestApiSession()),
      },
    )

    const dialog = await screen.findByRole("dialog", {
      name: "Save and publish NHS Wales App?",
    })
    expect(
      within(dialog).queryByRole("button", { name: "Back" }),
    ).not.toBeInTheDocument()

    await user.keyboard("{Escape}")
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it("hides the Save and publish… shortcut completely when canPublish is false (ADR-019)", async () => {
    await renderInScope(
      <ControlledSaveDraftDialog canPublish={false} onConfirm={vi.fn()} />,
      {
        scope: "dhcw",
        authMode: "api",
        authState: apiConnected(createTestApiSession()),
      },
    )

    const dialog = await screen.findByRole("dialog", {
      name: "Save to shared draft?",
    })
    expect(
      within(dialog).queryByRole("button", { name: /Save and publish/i }),
    ).not.toBeInTheDocument()
    expect(dialog).not.toHaveTextContent(/Ready to update the public site/i)
  })
})
