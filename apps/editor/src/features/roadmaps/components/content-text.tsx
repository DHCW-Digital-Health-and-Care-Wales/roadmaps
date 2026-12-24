import { Fragment } from "react"

import type {
  ContentLanguage,
  LocalisedText,
} from "@/domain/roadmap/localised-text"

import { useContent, useWritten } from "../hooks/use-content"
import { PART_SEPARATOR, type ShownContent } from "../shown-content"

/**
 * Roadmap content in the interface's language. English shown in place of empty Welsh
 * is marked `lang="en"`, so a screen reader reads it as English (WCAG 2.2 SC 3.1.2);
 * text in the interface's language carries no `lang` of its own. Inside a sentence it
 * is a `<Trans>` component, so only it is marked; an attribute takes `localise()`,
 * unmarked (ADR-008).
 */
export function ContentText({ value }: { value: LocalisedText }) {
  return <ShownText content={useContent()(value)} />
}

/**
 * Text shown in one language, `written`, whatever the interface's, marked where the two
 * differ. Inside a sentence it is a `<Trans>` component, as `ContentText` is.
 */
export function WrittenText({
  text,
  written,
}: {
  text: string
  written: ContentLanguage
}) {
  return <ShownText content={useWritten()(text, written)} />
}

/** Text already resolved (`useContent`, `useWritten`), marked where it takes a `lang`. */
export function ShownText({
  content: { text, lang },
}: {
  content: ShownContent
}) {
  return lang ? <span lang={lang}>{text}</span> : text
}

/** Texts already resolved, with commas between, each marked on its own. */
export function ShownTexts({
  contents,
}: {
  contents: readonly ShownContent[]
}) {
  return contents.map((content, index) => (
    // eslint-disable-next-line @eslint-react/no-array-index-key -- Two parts may read alike, so only the place is an identity.
    <Fragment key={index}>
      {index > 0 && PART_SEPARATOR}
      <ShownText content={content} />
    </Fragment>
  ))
}
