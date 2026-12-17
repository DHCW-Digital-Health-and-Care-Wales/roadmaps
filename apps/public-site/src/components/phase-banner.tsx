import { catalogues, supportedLanguages, useStrings } from "../i18n"
import frameClasses from "./frame.module.css"
import pageClasses from "./page.module.css"

/**
 * GOV.UK-style phase banner at the top of every page: the beta tag with a line
 * about the service. Its top padding follows the responsive header height,
 * so pages start below it without their own clearance;
 * index.css moves <main> down further while the mobile filter strip shows.
 * `bilingual` shows the line in every language for the generic 404.html.
 */
export function PhaseBanner({ bilingual = false }: { bilingual?: boolean }) {
  const strings = useStrings()
  return (
    <div className={frameClasses.phase}>
      <p className={pageClasses.content}>
        <strong>{strings.site.phaseBadge}</strong>
        <span>
          {bilingual
            ? supportedLanguages.map((value) => (
                <span key={value} lang={value}>
                  {catalogues[value].site.phaseBanner}
                </span>
              ))
            : strings.site.phaseBanner}
        </span>
      </p>
    </div>
  )
}
