import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { localise, type LocalisedText } from "@/domain/roadmap/localised-text"
import { useLanguage } from "@/i18n"

/** What the Change buttons of a list's entries do. */
export interface ListChange<Entry> {
  /** An entry's button's id, so focus can return to it. */
  idOf: (entry: Entry) => string
  /** While another write to the list is under way. */
  disabled: boolean
  onChange: (entry: Entry) => void
}

export interface ListChangeButtonProps<Entry> {
  entry: Entry
  change: ListChange<Entry>
}

/** Opens the side panel on a list's entry, named to assistive technology by the entry too. */
export function ListChangeButton<
  Entry extends { readonly name: LocalisedText },
>({ entry, change }: ListChangeButtonProps<Entry>) {
  const { t } = useTranslation()
  const language = useLanguage()
  return (
    <Button
      id={change.idOf(entry)}
      variant="secondary"
      size="sm"
      disabled={change.disabled}
      onClick={() => {
        change.onChange(entry)
      }}
    >
      {t("roadmaps.sharedLists.change")}{" "}
      <span className="sr-only">{localise(entry.name, language)}</span>
    </Button>
  )
}
