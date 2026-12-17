import { useState } from "react"
import { useStrings } from "../i18n"
import type { Roadmap, OrgFilter } from "../lib/types"
import {
  countInParentheses,
  isExpandable,
  placementHeading,
  placementHeadingId,
  roadmapGroups,
  showsPlacement,
} from "../lib/roadmap-helpers"
import { EmptyItems } from "./empty-items"
import { RoadmapListItem } from "./roadmap-list-item"
import linkClasses from "./links.module.css"
import pageClasses from "./page.module.css"
import readingClasses from "./reading.module.css"
import listClasses from "./roadmap-list.module.css"

/**
 * The roadmap as a compact, text-first list: counts at a glance, then each
 * section and horizon as rows that open to show the outcome and details.
 * Shown instead of the cards with `?view=list`.
 */
export function RoadmapList({
  roadmap,
  filter,
}: {
  roadmap: Roadmap
  filter: OrgFilter
}) {
  const strings = useStrings()
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())

  const groups = roadmapGroups(roadmap, filter).filter((g) =>
    showsPlacement(g.id, g.total),
  )
  // Keyed by the place in the unfiltered list, so rows stay open while filtering.
  const keyOf = (id: string, index: number) => `${id}-${String(index)}`
  const expandable = groups.flatMap((g) =>
    g.items.flatMap(({ item, index }) =>
      isExpandable(item) ? [keyOf(g.id, index)] : [],
    ),
  )

  const toggle = (key: string) => {
    setOpen((current) => {
      const next = new Set(current)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }

  return (
    <div id="roadmap" data-roadmap-anchor="" className={pageClasses.section}>
      <div className={pageClasses.content}>
        <div className={readingClasses.listColumn}>
          <nav
            aria-label={strings.roadmap.atAGlance}
            className={listClasses.glance}
          >
            <ul>
              {groups
                .filter((g) => g.glance)
                .map((g) => (
                  <li key={g.id}>
                    <a href={`#${placementHeadingId(g.id)}`} data-card-focus="">
                      <span className={listClasses.count}>
                        {g.items.length}
                        {g.items.length < g.total ? (
                          <span className={listClasses.total}>
                            {" "}
                            {strings.roadmap.ofTotal({ total: g.total })}
                          </span>
                        ) : null}
                      </span>
                      <span className={listClasses.label}>
                        {placementHeading(g.id, strings)}
                      </span>
                    </a>
                  </li>
                ))}
            </ul>
          </nav>

          {expandable.length > 0 ? (
            <div className={listClasses.actions}>
              <button
                type="button"
                className={linkClasses.action}
                onClick={() => {
                  setOpen(new Set(expandable))
                }}
              >
                {strings.roadmap.openAll}
              </button>
              <button
                type="button"
                className={linkClasses.action}
                onClick={() => {
                  setOpen(new Set())
                }}
              >
                {strings.roadmap.closeAll}
              </button>
            </div>
          ) : null}

          {groups.map((g) => (
            <section
              key={g.id}
              aria-labelledby={placementHeadingId(g.id)}
              data-roadmap-anchor=""
              className={listClasses.section}
            >
              <h2
                id={placementHeadingId(g.id)}
                className={pageClasses.sectionHeading}
              >
                {placementHeading(g.id, strings)}
                {filter.org ? (
                  <>
                    {" "}
                    <span className={readingClasses.sectionCount}>
                      {countInParentheses(
                        { shown: g.items.length, total: g.total },
                        strings,
                      )}
                    </span>
                  </>
                ) : null}
              </h2>
              {g.items.length > 0 ? (
                <ul>
                  {g.items.map(({ item, index }) => {
                    const key = keyOf(g.id, index)
                    return (
                      <RoadmapListItem
                        key={key}
                        item={item}
                        open={open.has(key)}
                        onToggle={() => {
                          toggle(key)
                        }}
                      />
                    )
                  })}
                </ul>
              ) : (
                <EmptyItems
                  filter={filter}
                  total={g.total}
                  headingId={placementHeadingId(g.id)}
                  className={readingClasses.emptyList}
                />
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
