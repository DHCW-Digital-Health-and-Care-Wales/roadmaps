import type { ReactNode } from "react"
import { useLanguage, useStrings } from "../i18n"
import type { RoadmapMeta, OrgFilter } from "../lib/types"
import { formatDate } from "../lib/roadmap-helpers"
import { pathFor, withOrgFilter } from "../lib/router"
import { BackLink } from "./back-link"
import { FamilyLabel } from "./family-label"
import { ContentText } from "./content-text"
import pageClasses from "./page.module.css"
import introClasses from "./roadmap-intro.module.css"

/**
 * Title section, rendered as the page's primary heading. A link back to all
 * roadmaps sits on the left of the top row and `controls` (the organisation
 * filter) on the right, in a column of its own on wide screens; the back link keeps
 * the organisation filter. Below them come the title, with the family as a
 * caption inside the h1, then the status, "last updated" date and product
 * lead, each shown only if set: stacked on small screens, on one line with
 * dots between from tablet width. The roadmap's "Our vision" follows, or the generic
 * intro if it has none, then `children`. A 4px edge in the roadmap's colour
 * closes the section; the colour is decorative and never used for text.
 */
export function RoadmapIntro({
  meta,
  filter,
  controls,
  children,
}: {
  meta: RoadmapMeta
  filter: OrgFilter
  controls?: ReactNode
  children?: ReactNode
}) {
  const { lang } = useLanguage()
  const strings = useStrings()
  const back = withOrgFilter(pathFor(lang, null), filter)
  const metaItems: { key: string; content: ReactNode }[] = []
  if (meta.statusLabel.en) {
    metaItems.push({
      key: "status",
      content: strings.roadmap.status({
        status: <ContentText value={meta.statusLabel} />,
      }),
    })
  }
  if (meta.lastUpdated) {
    metaItems.push({
      key: "updated",
      content: strings.roadmap.lastUpdated({
        date: (
          <time dateTime={meta.lastUpdated}>
            {formatDate(meta.lastUpdated, strings)}
          </time>
        ),
      }),
    })
  }
  if (meta.productLead) {
    metaItems.push({
      key: "lead",
      content: strings.roadmap.productLead({ name: meta.productLead }),
    })
  }

  return (
    <section
      id="about"
      aria-labelledby="roadmap-title"
      data-roadmap-anchor=""
      className={[pageClasses.intro, introClasses.band].join(" ")}
      style={{ borderBottomColor: meta.colour }}
    >
      <div className={[pageClasses.content, introClasses.layout].join(" ")}>
        <div className={introClasses.navigation}>
          <BackLink href={back} className={introClasses.back}>
            {strings.roadmap.allRoadmaps}
          </BackLink>
          {controls ? (
            <div className={introClasses.controls}>{controls}</div>
          ) : null}
        </div>

        <div className={introClasses.summary}>
          <h1 id="roadmap-title" tabIndex={-1} className={pageClasses.title}>
            {meta.family.en ? (
              <>
                <FamilyLabel
                  meta={meta}
                  as="span"
                  className={introClasses.family}
                >
                  {/* Absolute positioning would add a space before the colon in the name. */}
                  <span className={introClasses.colon}>:</span>
                </FamilyLabel>{" "}
              </>
            ) : null}
            <ContentText value={meta.title} />
          </h1>

          {metaItems.length > 0 ? (
            <p className={introClasses.metadata}>
              {metaItems.map(({ key, content }, index) => (
                <span key={key}>
                  {index > 0 ? (
                    <span aria-hidden="true" className={introClasses.separator}>
                      ·
                    </span>
                  ) : null}
                  {content}
                </span>
              ))}
            </p>
          ) : null}

          {meta.vision.en ? (
            <div id="vision" className={introClasses.vision}>
              <h2 className={pageClasses.sectionHeading}>
                {strings.roadmap.vision}
              </h2>
              <p className={introClasses.statement}>
                <ContentText value={meta.vision} />
              </p>
            </div>
          ) : (
            <p className={introClasses.introduction}>{strings.roadmap.intro}</p>
          )}
          {children}
        </div>
      </div>
    </section>
  )
}
