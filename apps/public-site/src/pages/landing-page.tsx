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
import linkClasses from "../components/links.module.css"
import pageClasses from "../components/page.module.css"
import landingClasses from "./landing-page.module.css"

/**
 * Landing page: a short introduction, jump links to each category, a search
 * and an organisation filter that narrow the cards, then more about the
 * roadmaps. Without JavaScript every roadmap is listed.
 */
export function LandingPage({
  roadmaps,
  filter,
  initialQuery = "",
}: {
  roadmaps: Roadmap[]
  filter: OrgFilter
  initialQuery?: string
}) {
  const { lang } = useLanguage()
  const strings = useStrings()
  const [query, setQuery] = useState(initialQuery)
  const groups = filterGroups(roadmaps, query, lang, filter)
  const shown = groups.reduce((sum, group) => sum + group.roadmaps.length, 0)

  return (
    <>
      <section aria-labelledby="landing-title" className={pageClasses.intro}>
        <div className={pageClasses.content}>
          <h1 id="landing-title" tabIndex={-1} className={pageClasses.title}>
            {strings.landing.title}
          </h1>
          <p className={pageClasses.introduction}>{strings.landing.intro}</p>
          <CategoryTiles tiles={categoryTiles(roadmaps, groups)} />
        </div>
      </section>

      <div className={pageClasses.body}>
        <div
          className={[pageClasses.content, landingClasses.sections].join(" ")}
        >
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
            <p className={landingClasses.notice}>
              {strings.landing.noRoadmaps}
            </p>
          )}
          <section
            aria-labelledby="about-roadmaps-heading"
            className={landingClasses.about}
          >
            <h2
              id="about-roadmaps-heading"
              className={pageClasses.sectionHeading}
            >
              {strings.landing.aboutHeading}
            </h2>
            <div className={pageClasses.paragraphs}>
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
  if (!filter.org) {
    return <p className={landingClasses.notice}>{strings.landing.noMatches}</p>
  }
  const organisation = <ContentText value={filter.org.shortName} />
  const message = query.trim()
    ? strings.landing.noMatchesFor
    : strings.landing.noWorkFor
  return (
    <div className={landingClasses.notice}>
      <p>{message({ organisation })}</p>
      <button
        type="button"
        onClick={() => {
          setOrgFilter(NO_ORG_FILTER)
          // The button goes, so move focus to the filter.
          openOrgFilter()
        }}
        className={linkClasses.action}
      >
        {strings.landing.showAllOrganisations}
      </button>
    </div>
  )
}
