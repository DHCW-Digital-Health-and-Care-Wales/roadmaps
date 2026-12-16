import { useStrings } from "../i18n"
import {
  categoryDescription,
  categorySectionId,
  type CategoryTile,
} from "../lib/roadmap-helpers"
import { CategoryIcon } from "./category-icon"
import { CategoryName } from "./category-name"

const NAV_ID = "categories"

const tileClasses =
  "flex h-full gap-3.5 rounded-card border border-border p-card text-compact text-foreground no-underline"

/**
 * Jump links to each category's section, with the number of matches. A
 * category with no matches has no section, so its tile is not a link.
 * Nothing is shown if there are no tiles.
 */
export function CategoryTiles({ tiles }: { tiles: CategoryTile[] }) {
  const strings = useStrings()
  if (tiles.length === 0) return null

  return (
    <nav id={NAV_ID} aria-labelledby={`${NAV_ID}-heading`} className="mt-8">
      <h2 id={`${NAV_ID}-heading`} className="sr-only">
        {strings.landing.browseCategories}
      </h2>
      <ul className="grid gap-card sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map(({ category, count }) => {
          const description = categoryDescription(category, strings)
          const content = (
            <>
              <CategoryIcon category={category} size="small" />
              <span>
                <span
                  className={`block text-item font-bold text-heading ${count ? "group-hover:underline" : ""}`}
                >
                  <CategoryName category={category} />
                </span>
                {description ? (
                  <span className="mt-0.5 block text-meta text-secondary">
                    {description}
                  </span>
                ) : null}
                <span className="mt-1.5 block text-meta text-secondary">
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
                  className={`group card-focus-ring ${tileClasses} bg-surface transition-shadow hover:border-border-strong hover:shadow-md`}
                >
                  {content}
                </a>
              ) : (
                <div className={`${tileClasses} bg-surface-subtle`}>
                  {content}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
