import type { ReactNode } from "react"
import { useLanguage } from "../i18n"
import type { OutlineLine, Outlines } from "../lib/types"

/**
 * An item's details in the page's language, as nested lists: each line with a
 * deeper `level` sits under the line above. A page in a language with no outline
 * shows the English one whole, marked `lang="en"` like `<RichText>`, so screen
 * readers switch pronunciation (WCAG 2.2 SC 3.1.2).
 */
export function DetailList({
  details,
  className = "",
}: {
  details: Outlines
  className?: string
}) {
  const { lang } = useLanguage()
  const own = details[lang]
  const lines = own.length > 0 ? own : details.en

  return (
    <ul
      lang={own.length > 0 ? undefined : "en"}
      className={`list-disc space-y-1 pl-5 text-foreground ${className}`}
    >
      {nest(lines, 0, 0)[0]}
    </ul>
  )
}

/**
 * The list items from `start` on at `level` or deeper, with where they end.
 * Indexes key the items: the text never reorders, and lines can repeat.
 */
function nest(
  lines: OutlineLine[],
  start: number,
  level: number,
): [ReactNode[], number] {
  const nodes: ReactNode[] = []
  let i = start
  let line = lines[i]
  while (line && line.level >= level) {
    const index = i
    let children: ReactNode = null
    i++
    const next = lines[i]
    if (next && next.level > line.level) {
      const [nested, after] = nest(lines, i, next.level)
      children = <ul className="mt-1 list-disc space-y-1 pl-5">{nested}</ul>
      i = after
    }
    nodes.push(
      <li key={index}>
        {line.text}
        {children}
      </li>,
    )
    line = lines[i]
  }
  return [nodes, i]
}
