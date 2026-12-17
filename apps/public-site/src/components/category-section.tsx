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
import categoryClasses from "./category.module.css"
import pageClasses from "./page.module.css"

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
      className={categoryClasses.section}
    >
      <div className={categoryClasses.heading}>
        <CategoryIcon category={category} size="large" />
        <div>
          <h2 id={headingId} className={pageClasses.sectionHeading}>
            <CategoryName category={category} />
          </h2>
          {description ? (
            <p className={categoryClasses.description}>{description}</p>
          ) : null}
        </div>
      </div>
      <ul className={categoryClasses.grid}>
        {roadmaps.map((roadmap) => (
          <ProductCard key={roadmap.slug} roadmap={roadmap} filter={filter} />
        ))}
      </ul>
    </section>
  )
}
