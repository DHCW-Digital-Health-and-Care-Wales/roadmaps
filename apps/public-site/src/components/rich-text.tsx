import { useResolved } from "../i18n"
import { parseTextBlocks } from "../lib/text"
import type { Localised } from "../lib/types"
import readingClasses from "./reading.module.css"

/**
 * Sheet text as paragraphs and bullet lists (see `parseTextBlocks`), marking
 * English fallbacks with `lang="en"` like `<ContentText>`.
 */
export function RichText({
  value,
  className = "",
}: {
  value: Localised
  className?: string | undefined
}) {
  const { text, lang } = useResolved(value)
  return (
    <div lang={lang} className={[readingClasses.richText, className].join(" ")}>
      {parseTextBlocks(text).map((block, i) =>
        block.type === "list" ? (
          // eslint-disable-next-line @eslint-react/no-array-index-key -- static text that never reorders, and items can repeat
          <ul key={i}>
            {block.items.map((item, j) => (
              // eslint-disable-next-line @eslint-react/no-array-index-key -- as above
              <li key={j}>{item}</li>
            ))}
          </ul>
        ) : (
          // eslint-disable-next-line @eslint-react/no-array-index-key -- as above
          <p key={i}>{block.text}</p>
        ),
      )}
    </div>
  )
}
