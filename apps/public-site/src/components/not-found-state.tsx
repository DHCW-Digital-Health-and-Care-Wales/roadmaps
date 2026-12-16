import {
  catalogues,
  supportedLanguages,
  useLanguage,
  useStrings,
} from "../i18n"
import { pathFor } from "../lib/router"
import { ArrowLink } from "./arrow-link"

/**
 * An empty `slug` gives the generic message for the prerendered 404.html, in
 * both languages because the page can't tell which was asked for without
 * JavaScript.
 */
export function NotFoundState({ slug }: { slug: string }) {
  const { lang } = useLanguage()
  const strings = useStrings()

  return (
    <section className="page-intro">
      <div className="mx-auto max-w-content">
        <h1 tabIndex={-1} className="text-title font-bold text-heading">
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
            <p className="mt-rhythm max-w-3xl text-foreground">
              {strings.notFound.body({ slug })}
            </p>
            <ArrowLink href={pathFor(lang, null)} className="mt-6">
              {strings.site.viewAllRoadmaps}
            </ArrowLink>
          </>
        ) : (
          supportedLanguages.map((value) => (
            <div key={value} lang={value} className="mt-8">
              <p className="max-w-3xl text-foreground">
                {catalogues[value].notFound.generic}
              </p>
              <ArrowLink
                href={pathFor(value, null)}
                clientSide={false}
                className="mt-6"
              >
                {catalogues[value].site.viewAllRoadmaps}
              </ArrowLink>
            </div>
          ))
        )}
      </div>
    </section>
  )
}
