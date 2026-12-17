import { useStrings } from "../i18n"
import {
  categoryDescription,
  categorySectionId,
  type CategoryTile,
} from "../lib/roadmap-helpers"
import { CategoryIcon } from "./category-icon"
import { CategoryName } from "./category-name"
import categoryClasses from "./category.module.css"
import hiddenClasses from "./visually-hidden.module.css"

const NAV_ID = "categories"

/**
 * Jump links to each category's section, with the number of matches. A
 * category with no matches has no section, so its tile is not a link.
 * Nothing is shown if there are no tiles.
 */
export function CategoryTiles({ tiles }: { tiles: CategoryTile[] }) {
  const strings = useStrings()
  if (tiles.length === 0) return null

  return (
    <nav
      id={NAV_ID}
      aria-labelledby={`${NAV_ID}-heading`}
      className={categoryClasses.tiles}
    >
      <h2 id={`${NAV_ID}-heading`} className={hiddenClasses.visuallyHidden}>
        {strings.landing.browseCategories}
      </h2>
      <ul className={categoryClasses.grid}>
        {tiles.map(({ category, count }) => {
          const description = categoryDescription(category, strings)
          const content = (
            <>
              <CategoryIcon category={category} size="small" />
              <span>
                <span className={categoryClasses.name}>
                  <CategoryName category={category} />
                </span>
                {description ? (
                  <span className={categoryClasses.description}>
                    {description}
                  </span>
                ) : null}
                <span className={categoryClasses.count}>
                  {strings.landing.roadmapCount(count)}
                </span>
              </span>
            </>
          )
          return (
            <li key={category.key}>
              {count ? (
                <a
                  href={`#${categorySectionId(category)}`}
                  data-card-focus=""
                  className={categoryClasses.tile}
                >
                  {content}
                </a>
              ) : (
                <div className={categoryClasses.tile}>{content}</div>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
