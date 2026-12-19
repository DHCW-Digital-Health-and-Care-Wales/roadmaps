import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { RoadmapPublicationState } from "@/domain/roadmap/roadmap"
import { renderWithI18n } from "@/test/render-with-i18n"

import { PublicationStatus } from "./publication-status"

const PUBLISHED_AT = "2026-12-10T12:00:00Z"

const NOT_PUBLISHED: RoadmapPublicationState = { kind: "not-published" }
const UP_TO_DATE: RoadmapPublicationState = {
  kind: "up-to-date",
  publishedAt: PUBLISHED_AT,
}
const DRAFT_AHEAD: RoadmapPublicationState = {
  kind: "draft-ahead",
  publishedAt: PUBLISHED_AT,
}

describe("PublicationStatus (STY-228, Design 3A)", () => {
  it("renders nothing when status is undefined (published Google Sheets roadmap)", () => {
    const { container } = renderWithI18n(
      <PublicationStatus status={undefined} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it("renders NotPublishedNotice (3A4) without a live region, showing action only when supplied", () => {
    const { container, rerender } = renderWithI18n(
      <PublicationStatus status={NOT_PUBLISHED} />,
    )
    expect(screen.getByText("Not published")).toBeInTheDocument()
    expect(
      screen.getByText("The public site doesn't show this roadmap."),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button")).toBeNull()
    expect(container.querySelector("[role='status'], [aria-live]")).toBeNull()

    rerender(
      <PublicationStatus
        status={NOT_PUBLISHED}
        action={<button type="button">Publish roadmap</button>}
      />,
    )
    expect(
      screen.getByRole("button", { name: "Publish roadmap" }),
    ).toBeInTheDocument()
  })

  it("renders 3A1 quiet published line without live region, and renders reserved action slot only when supplied", () => {
    const { container, rerender } = renderWithI18n(
      <PublicationStatus status={UP_TO_DATE} />,
    )
    expect(container).toHaveTextContent(
      "Published · 10 December 2026 · No unpublished draft changes.",
    )
    expect(container.querySelector("[role='status'], [aria-live]")).toBeNull()
    expect(screen.queryByRole("button")).toBeNull()

    rerender(
      <PublicationStatus
        status={UP_TO_DATE}
        action={<button type="button">Snapshots</button>}
      />,
    )
    expect(
      screen.getByRole("button", { name: "Snapshots" }),
    ).toBeInTheDocument()
  })

  it("renders 3A2/3A3 unpublished draft changes strip without live region, and renders reserved action slot only when supplied", () => {
    const { container, rerender } = renderWithI18n(
      <PublicationStatus status={DRAFT_AHEAD} />,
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
        status={DRAFT_AHEAD}
        action={<button type="button">View published version</button>}
      />,
    )
    expect(
      screen.getByRole("button", { name: "View published version" }),
    ).toBeInTheDocument()
  })

  it.each<{
    readonly label: string
    readonly status: RoadmapPublicationState
    readonly expected: string
  }>([
    {
      label: "3A1 up-to-date",
      status: { kind: "up-to-date", publishedAt: "not-a-date" },
      expected: "Published · No unpublished draft changes.",
    },
    {
      label: "3A2 draft-ahead",
      status: { kind: "draft-ahead", publishedAt: "not-a-date" },
      expected:
        "You're viewing the shared draft. The public site shows the version currently published.",
    },
  ])(
    "falls back gracefully without Invalid Date in $label when publishedAt is unparseable",
    ({ status, expected }) => {
      const { container } = renderWithI18n(
        <PublicationStatus status={status} />,
      )
      expect(container).toHaveTextContent(expected)
      expect(container.textContent).not.toMatch(/invalid date/i)
    },
  )

  it.each<{
    readonly label: string
    readonly status: RoadmapPublicationState
    readonly expected: string
  }>([
    {
      label: "3A1 up-to-date",
      status: UP_TO_DATE,
      expected:
        "Cyhoeddwyd · 10 Rhagfyr 2026 · Dim newidiadau drafft heb eu cyhoeddi.",
    },
    {
      label: "3A1 fallback",
      status: { kind: "up-to-date", publishedAt: "bad" },
      expected: "Cyhoeddwyd · Dim newidiadau drafft heb eu cyhoeddi.",
    },
  ])("renders natural Welsh in $label", ({ status, expected }) => {
    const { container } = renderWithI18n(
      <PublicationStatus status={status} />,
      {
        language: "cy",
      },
    )
    expect(container).toHaveTextContent(expected)
  })

  it.each<{
    readonly label: string
    readonly status: RoadmapPublicationState
    readonly expectedNote: string
  }>([
    {
      label: "3A2 draft-ahead",
      status: DRAFT_AHEAD,
      expectedNote:
        "Rydych chi'n gweld y drafft a rennir. Mae'r wefan gyhoeddus yn dangos y fersiwn a gyhoeddwyd ar 10 Rhagfyr 2026.",
    },
    {
      label: "3A2 fallback",
      status: { kind: "draft-ahead", publishedAt: "bad" },
      expectedNote:
        "Rydych chi'n gweld y drafft a rennir. Mae'r wefan gyhoeddus yn dangos y fersiwn sydd wedi'i chyhoeddi ar hyn o bryd.",
    },
  ])("renders natural Welsh in $label", ({ status, expectedNote }) => {
    renderWithI18n(<PublicationStatus status={status} />, { language: "cy" })
    expect(
      screen.getByText("Newidiadau drafft heb eu cyhoeddi"),
    ).toBeInTheDocument()
    expect(screen.getByText(expectedNote)).toBeInTheDocument()
  })

  it("incorporates private edits into 3A2 draft-ahead in English without a live region, keeping actions intact (STY-249 S1)", () => {
    const { container } = renderWithI18n(
      <PublicationStatus
        status={DRAFT_AHEAD}
        hasPrivateEdits
        action={
          <>
            <a href="#/published">View published version</a>
            <button type="button">Snapshots</button>
            <a href="#/latest">Publish latest</a>
          </>
        }
      />,
    )
    expect(screen.getByText("Unpublished changes")).toBeInTheDocument()
    expect(screen.queryByText("Unpublished draft changes")).toBeNull()
    expect(
      screen.getByText(
        "You're viewing the latest shared draft and your private edits. The public site shows the version published on 10 December 2026.",
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "View published version" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Snapshots" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Publish latest" }),
    ).toBeInTheDocument()
    expect(container.querySelector("[role='status'], [aria-live]")).toBeNull()
  })

  it("falls back gracefully without Invalid Date in 3A2 draft-ahead with private edits when publishedAt is unparseable (STY-249 S1)", () => {
    const { container } = renderWithI18n(
      <PublicationStatus
        status={{ kind: "draft-ahead", publishedAt: "not-a-date" }}
        hasPrivateEdits
      />,
    )
    expect(screen.getByText("Unpublished changes")).toBeInTheDocument()
    expect(
      screen.getByText(
        "You're viewing the latest shared draft and your private edits. The public site shows the version currently published.",
      ),
    ).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/invalid date/i)
  })

  it.each<{
    readonly label: string
    readonly status: RoadmapPublicationState
    readonly expectedNote: string
  }>([
    {
      label: "3A2 draft-ahead with private edits",
      status: DRAFT_AHEAD,
      expectedNote:
        "Rydych chi'n gweld y drafft diweddaraf a rennir a'ch golygiadau preifat. Mae'r wefan gyhoeddus yn dangos y fersiwn a gyhoeddwyd ar 10 Rhagfyr 2026.",
    },
    {
      label: "3A2 draft-ahead with private edits fallback",
      status: { kind: "draft-ahead", publishedAt: "bad" },
      expectedNote:
        "Rydych chi'n gweld y drafft diweddaraf a rennir a'ch golygiadau preifat. Mae'r wefan gyhoeddus yn dangos y fersiwn sydd wedi'i chyhoeddi ar hyn o bryd.",
    },
  ])(
    "renders natural Welsh in $label without a live region (STY-249 S1, S3)",
    ({ status, expectedNote }) => {
      const { container } = renderWithI18n(
        <PublicationStatus status={status} hasPrivateEdits />,
        { language: "cy" },
      )
      expect(screen.getByText("Newidiadau heb eu cyhoeddi")).toBeInTheDocument()
      expect(screen.getByText(expectedNote)).toBeInTheDocument()
      expect(container.querySelector("[role='status'], [aria-live]")).toBeNull()
    },
  )

  it("keeps 3A1 up-to-date and 3A4 not-published unchanged when hasPrivateEdits is true (STY-249 D2)", () => {
    const { container, rerender } = renderWithI18n(
      <PublicationStatus status={UP_TO_DATE} hasPrivateEdits />,
    )
    expect(container).toHaveTextContent(
      "Published · 10 December 2026 · No unpublished draft changes.",
    )
    expect(container.textContent).not.toMatch(/private edits/i)

    rerender(<PublicationStatus status={NOT_PUBLISHED} hasPrivateEdits />)
    expect(screen.getByText("Not published")).toBeInTheDocument()
    expect(
      screen.getByText("The public site doesn't show this roadmap."),
    ).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/private edits/i)
  })
})
