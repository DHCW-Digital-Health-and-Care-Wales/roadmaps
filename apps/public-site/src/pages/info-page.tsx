import { useLanguage, useStrings } from "../i18n"
import { INFO_PAGES } from "../lib/info-pages"
import { pathFor, type InfoPageId } from "../lib/router"
import { ArrowLink } from "../components/arrow-link"
import pageClasses from "../components/page.module.css"

/**
 * The accessibility statement or privacy note, on a page of its own: the
 * heading in a grey band that continues from the phase banner, as on the
 * other pages, then the text and a link to all roadmaps. The link isn't a back
 * link, as visitors may arrive here from anywhere.
 */
export function InfoPage({ page }: { page: InfoPageId }) {
  const { lang } = useLanguage()
  const strings = useStrings()
  const { heading, paragraphs } = INFO_PAGES[page](strings)
  const home = pathFor(lang, null)

  return (
    <>
      <div className={pageClasses.intro}>
        <h1
          tabIndex={-1}
          className={[pageClasses.content, pageClasses.title].join(" ")}
        >
          {heading}
        </h1>
      </div>
      <div className={pageClasses.body}>
        <div className={pageClasses.content}>
          <div className={pageClasses.paragraphs}>
            {paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
          <ArrowLink href={home}>{strings.site.viewAllRoadmaps}</ArrowLink>
        </div>
      </div>
    </>
  )
}
