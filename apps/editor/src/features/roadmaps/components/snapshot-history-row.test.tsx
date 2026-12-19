import { screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { RoadmapSnapshotMetadata } from "@/domain/roadmap/roadmap-snapshot"
import { renderInScope } from "@/test/render-with-providers"

import { SnapshotHistoryRow } from "./snapshot-history-row"

const SNAP_ID = "019b0000-0000-7000-8000-000000001006"

function makeRow(
  overrides: Partial<RoadmapSnapshotMetadata> = {},
): RoadmapSnapshotMetadata {
  return {
    id: SNAP_ID,
    revision: 15,
    kind: "save",
    createdAt: new Date(2026, 11, 14, 9, 35, 42, 125).toISOString(),
    author: { kind: "person", displayName: "Carys Evans" },
    note: null,
    isPublished: false,
    isLatestDraft: false,
    lastPublishedAt: null,
    ...overrides,
  }
}

describe("SnapshotHistoryRow (STY-188 S1, S6, S7, D2, D12)", () => {
  it("renders a link naming the formatted save time at requested precision, author, markers, last published date and wrapped note", async () => {
    const row = makeRow({
      note: "Clarified outpatient reminders",
      isLatestDraft: true,
      isPublished: true,
      lastPublishedAt: "2026-12-10T11:10:00Z",
    })

    await renderInScope(
      <ul>
        <SnapshotHistoryRow
          tenantSlug="dhcw"
          roadmapId="nhs-wales-app"
          row={row}
          precision="second"
          effective={{
            isLatestDraft: true,
            isPublished: true,
            lastPublishedAt: "2026-12-10T11:10:00Z",
          }}
          isViewing={false}
          onAttachNode={vi.fn()}
          onSelect={vi.fn()}
        />
      </ul>,
    )

    const link = screen.getByRole("link", {
      name: "14 December 2026, 09:35:42 — open saved version",
    })
    expect(link).toHaveAttribute(
      "href",
      `/dhcw/roadmaps/nhs-wales-app/snapshots/${SNAP_ID}`,
    )
    expect(screen.getByText("Carys Evans")).toBeInTheDocument()
    expect(screen.getByText("Latest draft")).toBeInTheDocument()
    expect(screen.getByText("Published")).toBeInTheDocument()
    expect(
      screen.getByText("Last published 10 December 2026"),
    ).toBeInTheDocument()
    expect(
      screen.getByText("Clarified outpatient reminders"),
    ).toBeInTheDocument()
    expect(screen.queryByText(/version\s*\d+/i)).toBeNull()
  })

  it("renders a non-linked current timestamp with Viewing marker when already open", async () => {
    const row = makeRow({
      author: { kind: "system", displayName: null },
    })

    await renderInScope(
      <ul>
        <SnapshotHistoryRow
          tenantSlug="dhcw"
          roadmapId="nhs-wales-app"
          row={row}
          precision="minute"
          effective={{
            isLatestDraft: false,
            isPublished: false,
            lastPublishedAt: null,
          }}
          isViewing
          onAttachNode={vi.fn()}
          onSelect={vi.fn()}
        />
      </ul>,
    )

    expect(screen.queryByRole("link")).toBeNull()
    expect(screen.getByText("14 December 2026, 09:35")).toBeInTheDocument()
    expect(screen.getByText("System")).toBeInTheDocument()
    expect(screen.getByText("Viewing")).toBeInTheDocument()
  })

  it("localises platform_job and missing person names, and renders Welsh labels while keeping original English notes verbatim", async () => {
    await renderInScope(
      <ul>
        <SnapshotHistoryRow
          tenantSlug="dhcw"
          roadmapId="nhs-wales-app"
          row={makeRow({
            id: "019b0000-0000-7000-8000-000000001001",
            author: { kind: "platform_job", displayName: null },
            note: "Clarified outpatient reminders",
          })}
          precision="millisecond"
          effective={{
            isLatestDraft: true,
            isPublished: true,
            lastPublishedAt: "2026-12-10T11:10:00Z",
          }}
          isViewing
          onAttachNode={vi.fn()}
          onSelect={vi.fn()}
        />
        <SnapshotHistoryRow
          tenantSlug="dhcw"
          roadmapId="nhs-wales-app"
          row={makeRow({
            id: "019b0000-0000-7000-8000-000000001002",
            author: { kind: "person", displayName: null },
          })}
          precision="minute"
          effective={{
            isLatestDraft: false,
            isPublished: false,
            lastPublishedAt: null,
          }}
          isViewing={false}
          onAttachNode={vi.fn()}
          onSelect={vi.fn()}
        />
      </ul>,
      { language: "cy" },
    )

    expect(
      screen.getByText("14 Rhagfyr 2026, 09:35:42.125"),
    ).toBeInTheDocument()
    expect(screen.getByText("Tasg y platfform")).toBeInTheDocument()
    expect(screen.getByText("Enw ddim ar gael")).toBeInTheDocument()
    expect(screen.getByText("Drafft diweddaraf")).toBeInTheDocument()
    expect(screen.getByText("Cyhoeddwyd")).toBeInTheDocument()
    expect(screen.getByText("Wrthi'n gweld")).toBeInTheDocument()
    expect(
      screen.getByText("Cyhoeddwyd ddiwethaf ar 10 Rhagfyr 2026"),
    ).toBeInTheDocument()
    expect(
      screen.getByText("Clarified outpatient reminders"),
    ).toBeInTheDocument()
  })
})
