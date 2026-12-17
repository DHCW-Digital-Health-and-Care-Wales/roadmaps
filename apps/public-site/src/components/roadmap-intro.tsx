import type { ReactNode } from "react"
import { useLanguage, useStrings } from "../i18n"
import type { RoadmapMeta, OrgFilter } from "../lib/types"
import { formatDate } from "../lib/roadmap-helpers"
import { pathFor, withOrgFilter } from "../lib/router"
import { BackLink } from "./back-link"
import { FamilyLabel } from "./family-label"
import { ContentText } from "./content-text"
import pageClasses from "./page.module.css"
import readingClasses from "./reading.module.css"
import introClasses from "./roadmap-intro.module.css"
import metadataClasses from "./roadmap-metadata.module.css"

/**
 * The link back to all roadmaps keeps the organisation filter. The family
 * is a caption inside the h1, followed by the title. Below it come the
 * available metadata, the roadmap's vision (or a generic introduction)
 * and `children`. The roadmap colour is decorative and never used for text.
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
          <BackLink href={back} className={introClasses.backLink}>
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
                <FamilyLabel meta={meta} as="span">
                  {/* Absolute positioning would add a space before the colon in the name. */}
                  <span className={introClasses.colon}>:</span>
                </FamilyLabel>{" "}
              </>
            ) : null}
            <ContentText value={meta.title} />
          </h1>

          {metaItems.length > 0 ? (
            <p className={metadataClasses.intro}>
              {metaItems.map(({ key, content }, index) => (
                <span key={key}>
                  {index > 0 ? (
                    <span
                      aria-hidden="true"
                      className={metadataClasses.separator}
                    >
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
              <p
                className={[
                  pageClasses.introduction,
                  readingClasses.statement,
                ].join(" ")}
              >
                <ContentText value={meta.vision} />
              </p>
            </div>
          ) : (
            <p className={pageClasses.introduction}>{strings.roadmap.intro}</p>
          )}
          {children}
        </div>
      </div>
    </section>
  )
}
