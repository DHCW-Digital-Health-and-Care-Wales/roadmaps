import {
  type ContentLanguage,
  localise,
  type LocalisedText,
} from "@/domain/roadmap/localised-text"
import type { Organisation } from "@/domain/roadmap/organisation"

import { textOrder } from "./title-order"

/**
 * The order every screen shows organisations in (ADR-014): the national one first, then
 * by `label`, the text that screen shows for each, as people read `language`
 * (`textOrder`), then by ID. The repository promises no order, so a screen sorts what it
 * was given; `organisations` is not changed.
 */
export function sortOrganisations(
  organisations: readonly Organisation[],
  label: (organisation: Organisation) => string,
  language: ContentLanguage,
): Organisation[] {
  const compare = textOrder(language)
  return organisations.toSorted(
    (a, b) =>
      Number(b.national) - Number(a.national) ||
      compare(label(a), label(b)) ||
      (a.id < b.id ? -1 : 1),
  )
}

/**
 * The short names of the organisations among `ids` that `organisations` holds, in the
 * order every screen shows them; `[]` while the list is unread.
 */
export function shortNamesOf(
  organisations: readonly Organisation[] | undefined,
  ids: readonly string[],
  language: ContentLanguage,
): LocalisedText[] {
  return sortOrganisations(
    (organisations ?? []).filter(({ id }) => ids.includes(id)),
    ({ shortName }) => localise(shortName, language),
    language,
  ).map(({ shortName }) => shortName)
}
