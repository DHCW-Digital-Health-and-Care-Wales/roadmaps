import { screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { SidePanel } from "@/components/layout/side-panel"
import { DialogTitle } from "@/components/ui/dialog"
import { SINGLE_RECORD } from "@/domain/roadmap/testing/test-lists"
import { createTestRoadmap } from "@/domain/roadmap/testing/test-roadmap"
import type { Language } from "@/i18n"
import { renderInScope } from "@/test/render-with-providers"

import { usageImpact } from "../shared-lists/change-impact"
import { FamilyChangeConfirmation } from "./family-change-confirmation"

const ROADMAPS = ["Winter Pressures", "Bed Management", "Patient Flow"].map(
  (title) =>
    // Each says it isn't published: the usage alone decides.
    createTestRoadmap(title, title, { itemsLocation: title, published: false }),
)

/** API mode's confirmation of a change to a family's Welsh name alone. */
async function renderConfirmation(
  language: Language,
  draftRoadmapIds: string[],
  publishedRoadmapIds: string[],
) {
  await renderInScope(
    <SidePanel open onClose={() => undefined} finalFocus={() => null}>
      <DialogTitle id="title">Change</DialogTitle>
      <FamilyChangeConfirmation
        labelledBy="title"
        bilingual
        family={SINGLE_RECORD}
        changes={{ name: { en: SINGLE_RECORD.name.en, cy: "" } }}
        impact={usageImpact({ draftRoadmapIds, publishedRoadmapIds }, ROADMAPS)}
        membersChanged={false}
        busy={false}
        available
        onConfirm={() => undefined}
        onBack={() => undefined}
      />
    </SidePanel>,
    { authMode: "api", scope: "dhcw", language },
  )
}

function listed(heading: string) {
  return within(screen.getByRole("region", { name: heading }))
    .getAllByRole("listitem")
    .map((item) => item.textContent)
}

describe("FamilyChangeConfirmation in API mode (STY-248 D12)", () => {
  it.each([
    [
      "en",
      "Cofnod Sengl changes to None",
      ["Published versions: 3", "Shared drafts: 3"],
      "Published roadmaps show the change on the public site after its next update.",
      "Published roadmaps",
      "(no longer in its shared draft)",
      "+ 1 other roadmap",
      "In shared drafts only",
    ],
    [
      "cy",
      "Cofnod Sengl yn newid i Dim",
      ["Fersiynau a gyhoeddwyd: 3", "Drafftiau a rennir: 3"],
      "Bydd y mapiau trywydd sydd wedi'u cyhoeddi yn dangos y newid ar y wefan gyhoeddus ar ôl ei diweddariad nesaf.",
      "Mapiau trywydd wedi'u cyhoeddi",
      "(ddim yn ei ddrafft a rennir mwyach)",
      "+ 1 map trywydd arall",
      "Mewn drafftiau a rennir yn unig",
    ],
  ] as const)(
    "says in %s what changes, then each roadmap once, sorted, by whether a published version uses it",
    async (
      language,
      change,
      totals,
      timing,
      published,
      gone,
      other,
      drafts,
    ) => {
      await renderConfirmation(
        language,
        ["Winter Pressures", "Patient Flow", "unknown-1"],
        ["Winter Pressures", "Bed Management", "unknown-2"],
      )

      expect(screen.getByRole("definition")).toHaveTextContent(change)
      for (const said of [...totals, timing]) {
        expect(screen.getByText(said)).toBeInTheDocument()
      }
      expect(listed(published)).toEqual([
        `Bed Management ${gone}`,
        "Winter Pressures",
        other,
      ])
      expect(listed(drafts)).toEqual(["Patient Flow", other])
      expect(screen.queryByRole("link")).not.toBeInTheDocument()
    },
  )

  it.each([
    [
      "en",
      "No published version uses this family, so the public site won't change.",
      /Published/,
    ],
    [
      "cy",
      "Does dim fersiwn a gyhoeddwyd yn defnyddio'r teulu hwn, felly fydd y wefan gyhoeddus ddim yn newid.",
      /cyhoeddi$|Fersiynau/,
    ],
  ] as const)(
    "says in %s that the public site won't change when only shared drafts use it",
    async (language, message, published) => {
      await renderConfirmation(language, ["Patient Flow"], [])

      expect(screen.getByText(message)).toBeInTheDocument()
      expect(screen.queryByText(published)).not.toBeInTheDocument()
    },
  )
})
