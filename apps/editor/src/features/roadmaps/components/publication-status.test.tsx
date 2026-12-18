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
})
