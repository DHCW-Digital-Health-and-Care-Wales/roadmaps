import { screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { NO_CHANGES } from "@/domain/roadmap/roadmap-changes"
import { renderInScope } from "@/test/render-with-providers"

import { SaveDraftDialog } from "./save-draft-dialog"

describe("SaveDraftDialog (STY-187 D10)", () => {
  it("falls back to generic organisation wording when no workspace tenant is active", async () => {
    await renderInScope(
      <SaveDraftDialog
        open
        changes={{
          ...NO_CHANGES,
          roadmap: { title: { base: "Old", value: "New" } },
        }}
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
