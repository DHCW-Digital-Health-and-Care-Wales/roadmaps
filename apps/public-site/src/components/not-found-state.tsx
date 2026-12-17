import {
  catalogues,
  supportedLanguages,
  useLanguage,
  useStrings,
} from "../i18n"
import { pathFor } from "../lib/router"
import { ArrowLink } from "./arrow-link"
import pageClasses from "./information.module.css"

/**
 * An empty `slug` gives the generic message for the prerendered 404.html, in
 * both languages because the page can't tell which was asked for without
 * JavaScript.
 */
export function NotFoundState({ slug }: { slug: string }) {
  const { lang } = useLanguage()
  const strings = useStrings()

  return (
    <section className={pageClasses.intro}>
      <div className={pageClasses.content}>
        <h1 tabIndex={-1}>
          {slug ? (
            strings.notFound.heading
          ) : (
            <>
              <span lang="cy">{catalogues.cy.notFound.heading}</span> /{" "}
              <span lang="en">{catalogues.en.notFound.heading}</span>
            </>
          )}
        </h1>
        {slug ? (
          <>
            <p>{strings.notFound.body({ slug })}</p>
            <ArrowLink href={pathFor(lang, null)}>
              {strings.site.viewAllRoadmaps}
            </ArrowLink>
          </>
        ) : (
          supportedLanguages.map((value) => (
            <div key={value} lang={value} className={pageClasses.recovery}>
              <p>{catalogues[value].notFound.generic}</p>
              <ArrowLink href={pathFor(value, null)} clientSide={false}>
                {catalogues[value].site.viewAllRoadmaps}
              </ArrowLink>
            </div>
          ))
        )}
      </div>
    </section>
  )
}
