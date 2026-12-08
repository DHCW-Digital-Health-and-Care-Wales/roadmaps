import { useState } from "react"
import { type Roadmap, NO_ORG_FILTER, type OrgFilter } from "../lib/types"
import { openOrgFilter } from "../lib/focus"
import { useLanguage, useStrings } from "../i18n"
import {
  categorySectionId,
  categoryTiles,
  filterGroups,
  filterRoadmaps,
  organisationsWithWork,
  roadmapsStatus,
} from "../lib/roadmap-helpers"
import { setOrgFilter } from "../lib/router"
import { CategorySection } from "../components/category-section"
import { ContentText } from "../components/content-text"
import { CategoryTiles } from "../components/category-tiles"
import { FeedbackLink } from "../components/feedback-link"
import { OrgFilterDisclosure } from "../components/org-filter-disclosure"
import { SearchBar } from "../components/search-bar"

/**
 * Landing page: a short introduction, jump links to each category, a search
 * and an organisation filter that narrow the cards, then more about the
 * roadmaps. Without JavaScript every roadmap is listed.
 */
export function LandingPage({
  roadmaps,
  filter,
}: {
  roadmaps: Roadmap[]
  filter: OrgFilter
}) {
  const { lang } = useLanguage()
  const strings = useStrings()
  const [query, setQuery] = useState("")
  const groups = filterGroups(roadmaps, query, lang, filter)
  const shown = groups.reduce((sum, group) => sum + group.roadmaps.length, 0)

  return (
    <>
      <section aria-labelledby="landing-title" className="page-intro">
        <div className="mx-auto max-w-content">
          <h1
            id="landing-title"
            tabIndex={-1}
            className="text-3xl font-bold text-heading sm:text-4xl"
          >
            {strings.landing.title}
          </h1>
          <p className="mt-4 max-w-3xl text-lg leading-relaxed text-ink-900">
            {strings.landing.intro}
          </p>
          <CategoryTiles tiles={categoryTiles(roadmaps, groups)} />
        </div>
      </section>

      <div className="page-body">
        <div className="mx-auto flex max-w-content flex-col gap-(--block-gap)">
          {roadmaps.length > 0 ? (
            <>
              <SearchBar
                query={query}
                onQueryChange={setQuery}
                status={(q) =>
                  roadmapsStatus(
                    filterRoadmaps(roadmaps, q, lang, filter).length,
                    roadmaps.length,
                    q,
                    filter,
                    strings,
                    lang,
                  )
                }
              >
                <OrgFilterDisclosure
                  filter={filter}
                  organisations={organisationsWithWork(roadmaps)}
                  defaultOpen={Boolean(filter.org)}
                  className="mt-4"
                />
              </SearchBar>
              {groups.map((group) => (
                <CategorySection
                  key={categorySectionId(group.category)}
                  group={group}
                  filter={filter}
                />
              ))}
              {shown === 0 ? <NoMatches query={query} filter={filter} /> : null}
            </>
          ) : (
            <p className="rounded-card border border-border bg-surface-subtle p-5 font-medium text-ink-700">
              {strings.landing.noRoadmaps}
            </p>
          )}
          <section
            aria-labelledby="about-roadmaps-heading"
            className="max-w-3xl"
          >
            <h2
              id="about-roadmaps-heading"
              className="text-2xl font-bold text-heading"
            >
              {strings.landing.aboutHeading}
            </h2>
            <div className="mt-4 space-y-4 leading-relaxed text-ink-900">
              <p>{strings.landing.aboutOpen}</p>
              <p>{strings.landing.aboutBeta}</p>
              <p>{strings.landing.aboutFeedback}</p>
              <p>
                <FeedbackLink />
              </p>
            </div>
          </section>
        </div>
      </div>
    </>
  )
}

/** Says nothing matches, offering to clear the filter if there is one. */
function NoMatches({ query, filter }: { query: string; filter: OrgFilter }) {
  const strings = useStrings()
  const box =
    "rounded-card border border-border bg-surface-subtle p-5 font-medium text-ink-700"
  if (!filter.org) {
    return <p className={box}>{strings.landing.noMatches}</p>
  }
  const organisation = <ContentText value={filter.org.shortName} />
  const message = query.trim()
    ? strings.landing.noMatchesFor
    : strings.landing.noWorkFor
  return (
    <div className={box}>
      <p>{message({ organisation })}</p>
      <button
        type="button"
        onClick={() => {
          setOrgFilter(NO_ORG_FILTER)
          // The button goes, so move focus to the filter.
          openOrgFilter()
        }}
        className="mt-3 text-action underline underline-offset-4 hover:decoration-2"
      >
        {strings.landing.showAllOrganisations}
      </button>
    </div>
  )
}
