import { screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import {
  type Conflict,
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import {
  GP_AND_COMMUNITY_SERVICES,
  RETIRED_CATEGORY,
  TEST_CATEGORIES,
} from "@/domain/roadmap/testing/test-lists"
import {
  RETIRED_ORGANISATION,
  TEST_ORGANISATIONS,
} from "@/domain/roadmap/testing/test-organisations"
import { createTestRoadmapItem } from "@/domain/roadmap/testing/test-roadmap-item"
import type { Language } from "@/i18n"
import { connected } from "@/test/connected-state"
import { renderInScope } from "@/test/render-with-providers"

import { roadmapKeysFor } from "../hooks/roadmap-queries"
import { createInMemoryRoadmapRepository } from "../testing/in-memory-roadmap-repository"
import { marked } from "../testing/marked"
import { ConflictReviewDialog } from "./conflict-review-dialog"
import { openConflicts } from "./conflicts"

const item = createTestRoadmapItem("Online booking", {
  id: "item-1",
  organisationIds: ["cavuhb"],
})
const removed = createTestRoadmapItem("Video clinics", {
  id: "item-2",
  organisationIds: ["cavuhb"],
})
/** Mine: another category, one more organisation, and an item removed. */
const CHANGES: RoadmapChanges = {
  ...NO_CHANGES,
  roadmap: {
    categoryId: { base: "", value: GP_AND_COMMUNITY_SERVICES.id },
  },
  items: [
    {
      item,
      position: 0,
      fields: { organisationIds: { base: "cavuhb", value: "cavuhb,phw" } },
    },
  ],
  removals: [{ item: removed, position: 1 }],
}
/** Theirs: each now holds a category or an organisation that is retired. */
const CONFLICTS: Conflict[] = [
  {
    subject: "roadmap",
    field: "categoryId",
    base: "",
    pending: GP_AND_COMMUNITY_SERVICES.id,
    current: RETIRED_CATEGORY.id,
  },
  {
    subject: "item",
    item: { item, position: 0, fields: {} },
    field: "organisationIds",
    base: "cavuhb",
    pending: "cavuhb,phw",
    current: "hduhb,vunhst",
  },
  {
    subject: "removal",
    removal: { item: removed, position: 1 },
    current: { ...removed, organisationIds: ["vunhst", "unknown-id"] },
    fields: [
      {
        field: "organisationIds",
        base: "cavuhb",
        current: "vunhst,unknown-id",
      },
    ],
  },
]

async function renderReview(
  language: Language,
  names: { category?: string; organisation?: string } = {},
) {
  const category = {
    ...RETIRED_CATEGORY,
    name: { en: RETIRED_CATEGORY.name.en, cy: names.category ?? "" },
  }
  const organisation = {
    ...RETIRED_ORGANISATION,
    shortName: { en: "Velindre", cy: names.organisation ?? "" },
  }
  const repository = createInMemoryRoadmapRepository(
    [],
    {},
    {
      categories: [...TEST_CATEGORIES, category],
      organisations: [...TEST_ORGANISATIONS, organisation],
    },
  )
  const rendered = await renderInScope(
    <ConflictReviewDialog
      open
      onClose={vi.fn()}
      onClosed={vi.fn()}
      finalFocus={() => true}
      action="draft"
      conflicts={openConflicts(CONFLICTS, CHANGES)}
      pageItems={[]}
      removed={[]}
      hasPendingChanges
      onKeepMine={vi.fn()}
      onUseTheirs={vi.fn()}
      onPublish={vi.fn()}
    />,
    { authState: connected, language, repository },
  )
  return { ...rendered, repository, category }
}

/** What each conflict says the shared draft holds now. */
function theirs() {
  return within(screen.getByRole("dialog"))
    .getAllByRole("listitem")
    .map((each) => within(each).getAllByRole("definition")[1])
}

describe("ConflictReviewDialog with a retired category and organisations (STY-271 S3)", () => {
  it.each([
    {
      language: "en",
      values: [
        "Legacy Primary Care Retired",
        "Hywel Dda, Velindre Retired",
        "Velindre Retired, Name unavailable",
      ],
      english: [[], [], []],
    },
    {
      language: "cy",
      values: [
        "Legacy Primary Care Wedi'i ymddeol",
        "Hywel Dda, Velindre Wedi'i ymddeol",
        "Velindre Wedi'i ymddeol, Dydy'r enw ddim ar gael",
      ],
      english: [
        ["en: Legacy Primary Care"],
        ["en: Velindre"],
        ["en: Velindre"],
      ],
    },
  ] as const)(
    "names each and says it is retired, for an edit and a removal alike, never by an ID, in $language",
    async ({ language, values, english }) => {
      await renderReview(language)

      await waitFor(() => {
        const shown = theirs()
        values.forEach((value, index) => {
          expect(shown[index]).toHaveTextContent(value)
        })
        expect(shown.map((each) => each && marked(each))).toEqual(english)
      })
    },
  )

  it("says a category is retired once the list is read again, having listed it as active", async () => {
    const { queryClient, category } = await renderReview("en", {
      category: "Gofal",
      organisation: "Felindre",
    })
    const categories = roadmapKeysFor(null).categories()
    await waitFor(() => {
      expect(theirs()[0]).toHaveTextContent("Legacy Primary Care Retired")
    })
    queryClient.setQueryData(categories, [{ ...category, retiredAt: null }])
    await waitFor(() => {
      expect(theirs()[0]).toHaveTextContent(/Legacy Primary Care$/)
    })

    await queryClient.invalidateQueries({ queryKey: categories })

    await waitFor(() => {
      expect(theirs()[0]).toHaveTextContent("Legacy Primary Care Retired")
    })
  })
})
