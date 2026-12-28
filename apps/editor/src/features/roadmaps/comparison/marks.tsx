import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import type { Mark, MarkedText } from "@/domain/roadmap/marked-text"
import { cn } from "@/lib/utils"

import { ShownText } from "../components/content-text"
import { useWritten } from "../hooks/use-content"
import { unmarked } from "../shown-content"

const MARK_CLASSES = {
  removed: "bg-status-danger-bg text-status-danger-fg line-through",
  added:
    "bg-status-success-bg text-status-success-fg underline underline-offset-3",
} as const

/**
 * Something removed or added, whole: struck through or underlined as well as coloured, and
 * named for a screen reader, since few read out `<del>` and `<ins>` (STY-278 S4).
 */
export function Marked({
  mark,
  inText = false,
  children,
}: {
  mark: Mark
  /** Words run on from it, so a screen reader hears where it ends too. */
  inText?: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  if (mark === "same") return children
  const Element = mark === "removed" ? "del" : "ins"
  return (
    <Element
      className={cn(
        "box-decoration-clone px-0.5 decoration-2",
        MARK_CLASSES[mark],
      )}
    >
      <span className="sr-only">{t(`roadmaps.comparison.marks.${mark}`)} </span>
      {children}
      {inText && (
        <span className="sr-only"> {t("roadmaps.comparison.marks.end")}</span>
      )}
    </Element>
  )
}

/**
 * A text of two versions as one, its removed and added words marked. The white space at
 * either end of a run is left out of its mark; where a run is white space alone, that is
 * the change, so it is shown.
 */
export function MarkedWords({
  words,
  written,
}: {
  words: readonly MarkedText[]
  /** The language the text is in; `null` for a name, which is in none. */
  written: ContentLanguage | null
}) {
  const writtenIn = useWritten()
  const shown = (text: string) => (
    <ShownText
      content={written === null ? unmarked(text) : writtenIn(text, written)}
    />
  )
  return words.map(({ mark, text }, at) => {
    const previous = words[at - 1]
    const core = text.trim()
    return (
      // eslint-disable-next-line @eslint-react/no-array-index-key -- Runs may read alike, so only the place is an identity.
      <span key={at}>
        {/* Old words and the new ones in their place, which nothing else parts. */}
        {previous !== undefined &&
          previous.mark !== "same" &&
          mark !== "same" &&
          !/\s$/u.test(previous.text) &&
          !/^\s/u.test(text) &&
          " "}
        {mark === "same" ? (
          shown(text)
        ) : core === "" ? (
          <MarkedSpace mark={mark} text={text} />
        ) : (
          <>
            {text.slice(0, text.length - text.trimStart().length)}
            <Marked mark={mark} inText>
              {shown(core)}
            </Marked>
            {text.slice(text.trimEnd().length)}
          </>
        )}
      </span>
    )
  })
}

/** White space removed or added with no word: a gap, or a sign for each line break. */
function MarkedSpace({ mark, text }: MarkedText) {
  const { t } = useTranslation()
  const breaks = text.split("\n").length - 1
  return (
    <>
      <Marked mark={mark} inText>
        <span aria-hidden="true">
          {breaks > 0 ? "↵".repeat(breaks) : "\u00a0"}
        </span>
        <span className="sr-only">
          {t(
            breaks > 0
              ? "roadmaps.comparison.marks.lineBreak"
              : "roadmaps.comparison.marks.space",
          )}
        </span>
      </Marked>
      {/* An added break still breaks the line. */}
      {mark === "added" && breaks > 0 && text}
    </>
  )
}
