import { useStrings } from "../i18n"
import { FEEDBACK_URL } from "../lib/links"
import linkClasses from "./links.module.css"

/** "Give feedback" in body text, opening the feedback issue form. */
export function FeedbackLink() {
  const strings = useStrings()
  return (
    <a
      href={FEEDBACK_URL}
      target="_blank"
      rel="noreferrer"
      className={[linkClasses.link, linkClasses.feedback].join(" ")}
    >
      {strings.site.giveFeedback}
    </a>
  )
}
