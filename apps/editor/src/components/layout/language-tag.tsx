import { useTranslation } from "react-i18next"

import type { ContentLanguage } from "@/domain/roadmap/localised-text"
import { cn } from "@/lib/utils"

/** English in DHCW's blue and Welsh in its plum, wherever the two sit side by side. */
const COLOUR_CLASSES: Record<ContentLanguage, string> = {
  en: "border-status-info-border bg-status-info-bg text-status-info-fg",
  cy: "border-language-cy-border bg-language-cy-bg text-language-cy-fg",
}

export interface LanguageTagProps {
  /** The language of the content it marks, whatever the interface's. */
  language: ContentLanguage
  /**
   * Whether assistive technology reads the language's name in place of its code. Leave
   * out beside text that already says it, such as a field's label.
   */
  named?: boolean
}

/** Marks content in both languages as `EN` or `CY` (STY-274). */
export function LanguageTag({ language, named = false }: LanguageTagProps) {
  const { t } = useTranslation()
  return (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "inline-block shrink-0 border px-1.5 text-body-xs font-bold uppercase",
          COLOUR_CLASSES[language],
        )}
      >
        {language}
      </span>
      {named && (
        <span className="sr-only">
          {t(`common.contentLanguages.${language}`)}
        </span>
      )}
    </>
  )
}
