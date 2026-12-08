import { useId } from "react"
import { useStrings } from "../i18n"
import {
  categoryDescription,
  categorySectionId,
  type CategoryGroup,
} from "../lib/roadmap-helpers"
import type { OrgFilter } from "../lib/types"
import { CategoryIcon } from "./category-icon"
import { CategoryName } from "./category-name"
import { ProductCard } from "./product-card"

/** One category's heading and roadmap cards. */
export function CategorySection({
  group: { category, roadmaps },
  filter,
}: {
  group: CategoryGroup
  filter: OrgFilter
}) {
  const strings = useStrings()
  const id = categorySectionId(category)
  // Not derived from the key, which could then name another category's section.
  const headingId = useId()
  const description = categoryDescription(category, strings)
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      // The margin keeps the gap above the heading when a tile jumps here.
      className="scroll-mt-(--block-gap)"
    >
      <div className="flex items-center gap-3.5">
        <CategoryIcon category={category} size="large" />
        <div>
          <h2 id={headingId} className="text-2xl font-bold text-heading">
            <CategoryName category={category} />
          </h2>
          {description ? (
            <p className="mt-0.5 text-ink-700">{description}</p>
          ) : null}
        </div>
      </div>
      <ul className="mt-6 card-gap grid sm:grid-cols-2 lg:grid-cols-3">
        {roadmaps.map((roadmap) => (
          <ProductCard key={roadmap.slug} roadmap={roadmap} filter={filter} />
        ))}
      </ul>
    </section>
  )
}
