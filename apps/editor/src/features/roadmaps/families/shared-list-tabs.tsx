import { useTranslation } from "react-i18next"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { activeEntries } from "@/domain/roadmap/active-entries"
import type { Category } from "@/domain/roadmap/category"
import type { Family } from "@/domain/roadmap/family"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { Roadmap } from "@/domain/roadmap/roadmap"

import { CategoriesSection } from "../categories/categories-section"
import { OrganisationsSection } from "../organisations/organisations-section"
import { FamiliesSection } from "./families-section"

export interface SharedListTabsProps {
  /** The id of the page's heading, which names the tabs. */
  labelledBy: string
  /** `null` without a usable family list. */
  families: readonly Family[] | null
  /** `null` without a usable category list. */
  categories: readonly Category[] | null
  organisations: readonly Organisation[]
  roadmaps: readonly Roadmap[]
}

/**
 * The shared lists, a tab each with how many active entries it has (STY-248 D6), whichever
 * its section shows (STY-247), the families open first. A tab's section is unmounted as another
 * opens, and its notice with it, so one `PinnedFoot` at most is ever up (D8). Key it by its
 * tenant.
 */
export function SharedListTabs({
  labelledBy,
  families,
  categories,
  organisations,
  roadmaps,
}: SharedListTabsProps) {
  const { t } = useTranslation()
  const label = (name: string, list: readonly unknown[] | null) =>
    list === null
      ? name
      : t("roadmaps.sharedLists.counted", { name, total: list.length })
  return (
    <Tabs defaultValue="families">
      <TabsList aria-labelledby={labelledBy}>
        <TabsTrigger value="families">
          {label(t("roadmaps.families.heading"), families)}
        </TabsTrigger>
        <TabsTrigger value="categories">
          {label(
            t("roadmaps.families.categories.heading"),
            categories && activeEntries(categories),
          )}
        </TabsTrigger>
        <TabsTrigger value="organisations">
          {label(
            t("roadmaps.families.organisations.heading"),
            activeEntries(organisations),
          )}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="families">
        <FamiliesSection families={families} roadmaps={roadmaps} />
      </TabsContent>
      <TabsContent value="categories">
        <CategoriesSection categories={categories} />
      </TabsContent>
      <TabsContent value="organisations">
        <OrganisationsSection organisations={organisations} />
      </TabsContent>
    </Tabs>
  )
}
