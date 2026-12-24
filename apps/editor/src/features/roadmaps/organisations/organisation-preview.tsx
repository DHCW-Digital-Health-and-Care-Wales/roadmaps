import { Trans, useTranslation } from "react-i18next"

import { LanguageTag } from "@/components/layout/language-tag"
import {
  CONTENT_LANGUAGES,
  type ContentLanguage,
  type LocalisedText,
} from "@/domain/roadmap/localised-text"
import { organisationLabel } from "@/domain/roadmap/organisation"
import { collapseWhiteSpace } from "@/lib/text"

import { WrittenText } from "../components/content-text"

export interface OrganisationPreviewProps {
  /** Both as typed. */
  shortName: LocalisedText
  abbreviation: LocalisedText
}

/**
 * How an organisation being typed will show where someone chooses an item's organisations,
 * a line for each interface language (STY-246 D12). It changes with each letter typed, so
 * nothing announces it.
 */
export function OrganisationPreview({
  shortName,
  abbreviation,
}: OrganisationPreviewProps) {
  const { t } = useTranslation()
  const typed = {
    shortName: collapsed(shortName),
    abbreviation: collapsed(abbreviation),
  }
  return (
    <div className="flex flex-col gap-2 border p-4">
      <p className="font-bold">
        {t("roadmaps.families.organisations.preview.title")}
      </p>
      {typed.shortName.en === "" ? (
        <p className="text-muted-foreground">
          {t("roadmaps.families.organisations.preview.empty")}
        </p>
      ) : (
        <>
          {CONTENT_LANGUAGES.map((language) => (
            <PreviewLine key={language} language={language} {...typed} />
          ))}
          <p className="text-body-xs text-muted-foreground">
            {t("roadmaps.families.organisations.preview.note")}
          </p>
        </>
      )}
    </div>
  )
}

function PreviewLine({
  language,
  ...typed
}: OrganisationPreviewProps & { language: ContentLanguage }) {
  const { t } = useTranslation()
  const { shortName, abbreviation } = organisationLabel(typed, language)
  const name = (
    <WrittenText written={shortName.language} text={shortName.text} />
  )
  const fallsBack = [shortName, abbreviation].some(
    (part) => part !== null && part.language !== language,
  )
  return (
    <p className="flex items-baseline gap-2">
      <LanguageTag language={language} named />{" "}
      <span className="min-w-0 wrap-anywhere">
        {abbreviation ? (
          <Trans
            i18nKey="roadmaps.families.organisations.preview.label"
            components={{
              name,
              abbreviation: (
                <WrittenText
                  written={abbreviation.language}
                  text={abbreviation.text}
                />
              ),
            }}
          />
        ) : (
          name
        )}
        {fallsBack && (
          <>
            {" "}
            <span className="text-body-xs text-muted-foreground">
              {t("roadmaps.families.organisations.preview.fallback")}
            </span>
          </>
        )}
      </span>
    </p>
  )
}

function collapsed({ en, cy }: LocalisedText): LocalisedText {
  return { en: collapseWhiteSpace(en), cy: collapseWhiteSpace(cy) }
}
