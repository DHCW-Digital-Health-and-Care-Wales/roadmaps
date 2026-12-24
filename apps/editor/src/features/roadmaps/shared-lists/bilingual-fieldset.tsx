import type { Ref } from "react"
import { useTranslation } from "react-i18next"

import { LanguageTag } from "@/components/layout/language-tag"
import { Input } from "@/components/ui/input"
import {
  CONTENT_LANGUAGES,
  type ContentLanguage,
  type LocalisedText,
} from "@/domain/roadmap/localised-text"

import { FormField } from "../components/form-field"

export interface BilingualFieldsetProps {
  /** The inputs' ids are made from it. */
  id: string
  /** What the pair names, such as "Name". */
  legend: string
  value: LocalisedText
  /** What is wrong with each input, as an instruction. */
  errors: Partial<Record<ContentLanguage, string | undefined>>
  refs: Record<ContentLanguage, Ref<HTMLInputElement>>
  readOnly: boolean
  /**
   * Something to know about the pair, which doesn't stop it being saved: said as it comes
   * up, and `null` until then. Leave out where there is never any.
   */
  hint?: string | null | undefined
  onChange: (value: LocalisedText) => void
}

/**
 * One text of a list's entry in English and, optionally, Welsh, one input above the other.
 * Neither input carries a `lang`, which would tell a screen reader the wrong language
 * while someone types the other (ADR-008).
 */
export function BilingualFieldset({
  id,
  legend,
  value,
  errors,
  refs,
  readOnly,
  hint,
  onChange,
}: BilingualFieldsetProps) {
  const { t } = useTranslation()
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 font-bold">{legend}</legend>
      {CONTENT_LANGUAGES.map((language) => (
        <FormField
          key={language}
          id={`${id}-${language}`}
          label={
            language === "en"
              ? t("common.contentLanguages.en")
              : t("roadmaps.sharedLists.welshOptional")
          }
          labelSize="sm"
          tag={<LanguageTag language={language} />}
          error={errors[language]}
        >
          {(control) => (
            <Input
              ref={refs[language]}
              value={value[language]}
              autoComplete="off"
              readOnly={readOnly}
              // Browsers rarely have a Welsh dictionary, and would mark every word.
              spellCheck={language === "en"}
              {...control}
              onChange={(event) => {
                onChange({ ...value, [language]: event.target.value })
              }}
            />
          )}
        </FormField>
      ))}
      {hint !== undefined && (
        // Mounted before it says anything, so that it is announced when it does.
        <p role="status" className="text-muted-foreground empty:-mt-3">
          {hint}
        </p>
      )}
    </fieldset>
  )
}
