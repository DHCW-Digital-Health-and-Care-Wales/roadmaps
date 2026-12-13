import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import { localise } from "@/domain/roadmap/localised-text"
import type { Roadmap } from "@/domain/roadmap/roadmap"

const collators = new Map<ContentLanguage, Intl.Collator>()

/**
 * Compares text as people read `language`: accents fold in, numbers sort by value. One
 * collator per language, made the first time it is asked for, so a list sorted on every
 * render makes none.
 */
export function textOrder(
  language: ContentLanguage,
): (a: string, b: string) => number {
  let collator = collators.get(language)
  if (!collator) {
    collator = new Intl.Collator(language, { numeric: true })
    collators.set(language, collator)
  }
  return collator.compare
}

/**
 * Orders roadmaps by title as people read `language` (`textOrder`), so every list of
 * them, the main page's groups and a member's assigned roadmaps alike, sorts the same.
 */
export function titleOrder(
  language: ContentLanguage,
): (a: Pick<Roadmap, "title">, b: Pick<Roadmap, "title">) => number {
  const compare = textOrder(language)
  return (a, b) =>
    compare(localise(a.title, language), localise(b.title, language))
}
