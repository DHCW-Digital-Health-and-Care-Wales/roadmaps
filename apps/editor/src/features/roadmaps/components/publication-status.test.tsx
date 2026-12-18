import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { RoadmapDraftStatus } from "@/domain/roadmap/roadmap"
import { renderWithI18n } from "@/test/render-with-i18n"

import { PublicationStatus } from "./publication-status"

const SNAP_1 = "0190f1c2-0000-7000-8000-000000000001"
const SNAP_2 = "0190f1c2-0000-7000-8000-000000000002"
const PUBLISHED_AT = "2026-12-10T12:00:00Z"

const UP_TO_DATE: RoadmapDraftStatus = {
  latestSnapshotId: SNAP_1,
  publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
  hasUnpublishedChanges: false,
}

const DRAFT_AHEAD: RoadmapDraftStatus = {
  latestSnapshotId: SNAP_2,
  publication: { snapshotId: SNAP_1, publishedAt: PUBLISHED_AT },
  hasUnpublishedChanges: true,
}

const UNPUBLISHED: RoadmapDraftStatus = {
  latestSnapshotId: SNAP_1,
  publication: null,
  hasUnpublishedChanges: false,
}

describe("PublicationStatus (STY-228, Design 3A)", () => {
  describe("Google Sheets mode (draftStatus omitted)", () => {
    it("renders nothing when published", () => {
      const { container } = renderWithI18n(<PublicationStatus published />)
      expect(container).toBeEmptyDOMElement()
    })

    it("renders NotPublishedNotice with its action when unpublished", () => {
      renderWithI18n(
        <PublicationStatus
          published={false}
          action={<button type="button">Publish roadmap</button>}
        />,
      )
      expect(screen.getByText("Not published")).toBeInTheDocument()
      expect(
        screen.getByText("The public site doesn't show this roadmap."),
      ).toBeInTheDocument()
      expect(
        screen.getByRole("button", { name: "Publish roadmap" }),
      ).toBeInTheDocument()
    })
  })

  describe("API mode (draftStatus present)", () => {
    it("renders 3A4 NotPublishedNotice when publication is null, omitting action when absent", () => {
      const { container } = renderWithI18n(
        <PublicationStatus published={false} draftStatus={UNPUBLISHED} />,
      )
      expect(screen.getByText("Not published")).toBeInTheDocument()
      expect(screen.queryByRole("button")).toBeNull()
      expect(container.querySelector("[role='status'], [aria-live]")).toBeNull()
    })

    it("falls back to NotPublishedNotice if published is false even when draftStatus still carries a publication", () => {
      renderWithI18n(
        <PublicationStatus published={false} draftStatus={UP_TO_DATE} />,
      )
      expect(screen.getByText("Not published")).toBeInTheDocument()
      expect(screen.queryByText(/No unpublished draft changes/)).toBeNull()
    })

    it("renders 3A1 quiet published line without live region, and renders reserved action slot only when supplied", () => {
      const { container, rerender } = renderWithI18n(
        <PublicationStatus published draftStatus={UP_TO_DATE} />,
      )
      expect(container).toHaveTextContent(
        "Published · 10 December 2026 · No unpublished draft changes.",
      )
      expect(container.querySelector("[role='status'], [aria-live]")).toBeNull()
      expect(screen.queryByRole("button")).toBeNull()

      rerender(
        <PublicationStatus
          published
          draftStatus={UP_TO_DATE}
          action={<button type="button">Snapshots</button>}
        />,
      )
      expect(
        screen.getByRole("button", { name: "Snapshots" }),
      ).toBeInTheDocument()
    })

    it("renders 3A2/3A3 unpublished draft changes strip without live region, and renders reserved action slot only when supplied", () => {
      const { container, rerender } = renderWithI18n(
        <PublicationStatus published draftStatus={DRAFT_AHEAD} />,
      )
      expect(screen.getByText("Unpublished draft changes")).toBeInTheDocument()
      expect(
        screen.getByText(
          "You're viewing the shared draft. The public site shows the version published on 10 December 2026.",
        ),
      ).toBeInTheDocument()
      expect(container.querySelector("[role='status'], [aria-live]")).toBeNull()
      expect(screen.queryByRole("button")).toBeNull()

      rerender(
        <PublicationStatus
          published
          draftStatus={DRAFT_AHEAD}
          action={<button type="button">View published version</button>}
        />,
      )
      expect(
        screen.getByRole("button", { name: "View published version" }),
      ).toBeInTheDocument()
    })

    it.each([
      {
        label: "3A1 up-to-date",
        draftStatus: {
          ...UP_TO_DATE,
          publication: { snapshotId: SNAP_1, publishedAt: "not-a-date" },
        },
        expected: "Published · No unpublished draft changes.",
      },
      {
        label: "3A2 draft-ahead",
        draftStatus: {
          ...DRAFT_AHEAD,
          publication: { snapshotId: SNAP_1, publishedAt: "not-a-date" },
        },
        expected:
          "You're viewing the shared draft. The public site shows the version currently published.",
      },
    ])(
      "falls back gracefully without Invalid Date in $label when publishedAt is unparseable",
      ({ draftStatus, expected }) => {
        const { container } = renderWithI18n(
          <PublicationStatus published draftStatus={draftStatus} />,
        )
        expect(container).toHaveTextContent(expected)
        expect(container.textContent).not.toMatch(/invalid date/i)
      },
    )

    it.each([
      {
        label: "3A1 up-to-date",
        draftStatus: UP_TO_DATE,
        expected:
          "Cyhoeddwyd · 10 Rhagfyr 2026 · Dim newidiadau drafft heb eu cyhoeddi.",
      },
      {
        label: "3A2 draft-ahead",
        draftStatus: DRAFT_AHEAD,
        expected:
          "Newidiadau drafft heb eu cyhoeddiRydych chi'n gweld y drafft a rennir. Mae'r wefan gyhoeddus yn dangos y fersiwn a gyhoeddwyd ar 10 Rhagfyr 2026.",
      },
      {
        label: "3A1 fallback",
        draftStatus: {
          ...UP_TO_DATE,
          publication: { snapshotId: SNAP_1, publishedAt: "bad" },
        },
        expected: "Cyhoeddwyd · Dim newidiadau drafft heb eu cyhoeddi.",
      },
      {
        label: "3A2 fallback",
        draftStatus: {
          ...DRAFT_AHEAD,
          publication: { snapshotId: SNAP_1, publishedAt: "bad" },
        },
        expected:
          "Newidiadau drafft heb eu cyhoeddiRydych chi'n gweld y drafft a rennir. Mae'r wefan gyhoeddus yn dangos y fersiwn sydd wedi'i chyhoeddi ar hyn o bryd.",
      },
    ])("renders natural Welsh in $label", ({ draftStatus, expected }) => {
      const { container } = renderWithI18n(
        <PublicationStatus published draftStatus={draftStatus} />,
        { language: "cy" },
      )
      expect(container).toHaveTextContent(expected)
      expect(container.textContent).not.toMatch(/\bscratch\b/i)
    })
  })
})
