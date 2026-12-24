import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { PublishOutcome } from "@/domain/roadmap/roadmap-changes"
import {
  MEDICINES_AND_DIAGNOSTICS,
  SINGLE_RECORD,
  TEST_CATEGORIES,
  TEST_FAMILIES,
} from "@/domain/roadmap/testing/test-lists"
import {
  RETIRED_ORGANISATION,
  TEST_ORGANISATIONS,
} from "@/domain/roadmap/testing/test-organisations"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import type { Language } from "@/i18n"
import { connected } from "@/test/connected-state"
import { renderWithProviders } from "@/test/render-with-providers"

import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import {
  confirmRoadmapEdit,
  openEditRoadmapDialog,
} from "../testing/roadmap-dialog"
import { main } from "../testing/roadmap-page"

// A publish refused for choices no longer listed names them, keeping every change
// (STY-149 S3).

const roadmap = createTestRoadmap("producta", "Product A roadmap", {
  familyId: SINGLE_RECORD.id,
  family: SINGLE_RECORD.name,
  colour: SINGLE_RECORD.colour,
})

/** The family chosen, and one item's tags and organisations, one not in the list read, and another's. */
const NOT_LISTED: PublishOutcome = {
  status: "not-listed",
  unlisted: {
    fields: [{ field: "familyId", id: MEDICINES_AND_DIAGNOSTICS.id }],
    items: [
      {
        itemId: null,
        title: { en: "First item", cy: "Eitem gyntaf" },
        tags: [
          { en: "Wheelchair users", cy: "" },
          { en: "Carers", cy: "Gofalwyr" },
        ],
        organisationIds: ["sbuhb", "unknown-organisation"],
      },
      {
        itemId: null,
        title: { en: "Second item", cy: "" },
        tags: [],
        organisationIds: [RETIRED_ORGANISATION.id],
      },
    ],
  },
}

/** Chooses another family on the roadmap's page and publishes it, refused as not listed. */
async function publishRefused(language: Language) {
  const user = userEvent.setup()
  const repository = createInMemoryRoadmapRepository(
    [roadmap],
    {
      producta: [
        createTestRoadmapItem("First item", { organisationIds: ["cavuhb"] }),
      ],
    },
    {
      families: TEST_FAMILIES,
      categories: TEST_CATEGORIES,
      organisations: [...TEST_ORGANISATIONS, RETIRED_ORGANISATION],
    },
  )
  vi.spyOn(repository, "publishRoadmapChanges").mockResolvedValue(NOT_LISTED)
  await renderWithProviders({
    path: "/roadmaps/producta",
    authState: connected,
    repository,
    language,
  })
  await main().findByRole("heading", { level: 3, name: "First item" })
  const form = await openEditRoadmapDialog(user, language)
  const family = await form.findByRole("combobox", {
    name: language === "en" ? "Family" : "Teulu",
  })
  await vi.waitFor(() => {
    expect(family).toBeEnabled()
  })
  await user.selectOptions(family, MEDICINES_AND_DIAGNOSTICS.id)
  await confirmRoadmapEdit(user, language)
  const publish =
    language === "en" ? "Publish changes" : "Cyhoeddi'r newidiadau"
  await user.click(main().getByRole("button", { name: publish }))
  await user.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: publish,
    }),
  )
  return main().findByRole("alert")
}

/** Each of the notice's lines. */
function linesOf(notice: HTMLElement) {
  return [...notice.querySelectorAll("p")].map((line) => line.textContent)
}

/** Each name the notice marks as English. */
function markedEnglish(notice: HTMLElement) {
  return [...notice.querySelectorAll('[lang="en"]')].map(
    (each) => each.textContent,
  )
}

describe("A publish refused for choices no longer listed (STY-149 S3)", () => {
  it.each([
    {
      language: "en",
      title: "Some choices are no longer listed",
      lines: [
        "Family: Medicines & Diagnostics",
        "Tags on “First item”: Wheelchair users, Carers",
        "Organisations on “First item”: Swansea Bay, Name unavailable",
        "Organisation on “Second item”: Velindre",
        "Nothing was published. Change these choices, then publish again.",
        "Your changes are kept in this tab.",
      ],
      english: [],
    },
    {
      language: "cy",
      title: "Dydy rhai dewisiadau ddim wedi'u rhestru mwyach",
      lines: [
        "Teulu: Medicines & Diagnostics",
        "Tagiau ar “Eitem gyntaf”: Wheelchair users, Gofalwyr",
        "Sefydliadau ar “Eitem gyntaf”: Bae Abertawe, Dydy'r enw ddim ar gael",
        "Sefydliad ar “Second item”: Felindre",
        "Chafodd dim byd ei gyhoeddi. Newidiwch y dewisiadau hyn, yna cyhoeddwch eto.",
        "Mae eich newidiadau wedi'u cadw yn y tab hwn.",
      ],
      english: ["Medicines & Diagnostics", "Wheelchair users", "Second item"],
    },
  ] as const)(
    "names each list's choices, as the lists were read, in $language, keeping the changes",
    async ({ language, title, lines, english }) => {
      const notice = await publishRefused(language)

      expect(within(notice).getByText(title)).toBeVisible()
      expect(linesOf(notice)).toEqual(lines)
      expect(markedEnglish(notice)).toEqual(english)
      expect(
        main().getByText(
          language === "en"
            ? "1 unpublished change"
            : "1 newid heb ei gyhoeddi",
        ),
      ).toBeInTheDocument()
    },
  )
})
