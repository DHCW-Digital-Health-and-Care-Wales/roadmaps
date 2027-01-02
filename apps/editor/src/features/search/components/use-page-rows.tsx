import { useTranslation } from "react-i18next"

import { findName } from "@/features/roadmaps/find-name"
import { FoundText } from "@/features/roadmaps/navigation/found-text"
import { tenantLinks } from "@/features/roadmaps/navigation/workspace-links"
import { WORKSPACE_PAGES } from "@/features/roadmaps/navigation/workspace-pages"
import { searchKey } from "@/features/roadmaps/searchable-text"
import { useLanguage } from "@/i18n"

import type { BoxRow } from "./box-rows"

const PAGES = ["home", "families", "members"] as const

/**
 * The organisation's pages, or those whose name holds what was typed, in either language
 * (STY-323 S4): one found by its other name shows that too.
 */
export function usePageRows(tenantSlug: string, typed = ""): BoxRow[] {
  const { i18n } = useTranslation()
  const language = useLanguage()
  const [en, cy] = [i18n.getFixedT("en"), i18n.getFixedT("cy")]
  const links = tenantLinks(tenantSlug)
  const key = searchKey(typed)
  return PAGES.flatMap((page) => {
    const { nameKey, icon: Icon } = WORKSPACE_PAGES[page]
    const name = { en: en(nameKey), cy: cy(nameKey) }
    const { shown, other } = findName(name, key, language)
    if (key !== "" && !shown && !other) return []
    return {
      key: `page ${page}`,
      link: links[page],
      mark: <Icon aria-hidden="true" />,
      title: (
        <FoundText
          text={name[language]}
          parts={shown && [shown]}
          mark="highlight"
        />
      ),
      details: other && (
        <span lang={other.lang}>
          <FoundText text={other.text} parts={[other.part]} mark="highlight" />
        </span>
      ),
    }
  })
}
