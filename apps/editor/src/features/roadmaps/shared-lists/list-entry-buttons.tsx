import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { localise, type LocalisedText } from "@/domain/roadmap/localised-text"
import { useSessionAction } from "@/features/auth/session-action"
import { useLanguage } from "@/i18n"

/** What a button by one of a list's entries does. */
export type EntryAction = "change" | "retire" | "reinstate"

/** The buttons by each of a list's entries, for a member who may use them. */
export interface ListEntryActions<Entry> {
  offered: readonly EntryAction[]
  /** An entry's button's id, so focus can return to it. */
  idOf: (action: EntryAction, entry: Entry) => string
  /** While another write to the list is under way. */
  disabled: boolean
  onPress: (action: EntryAction, entry: Entry) => void
}

export interface ListEntryButtonsProps<Entry> {
  entry: Entry
  actions: ListEntryActions<Entry>
}

/** An entry's buttons, side by side, each named to assistive technology by the entry too. */
export function ListEntryButtons<
  Entry extends { readonly name: LocalisedText },
>({ entry, actions }: ListEntryButtonsProps<Entry>) {
  return (
    <div className="flex flex-wrap gap-2">
      {actions.offered.map((action) => (
        <EntryButton
          key={action}
          action={action}
          entry={entry}
          actions={actions}
        />
      ))}
    </div>
  )
}

/**
 * Change opens a form, which asks for a session only as it is saved; the others ask first,
 * as the question they open reads what uses the entry (STY-247 D11).
 */
function EntryButton<Entry extends { readonly name: LocalisedText }>({
  action,
  entry,
  actions: { idOf, disabled, onPress },
}: ListEntryButtonsProps<Entry> & { action: EntryAction }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const press = () => {
    onPress(action, entry)
  }
  const pressWithSession = useSessionAction(press)
  return (
    <Button
      id={idOf(action, entry)}
      variant="secondary"
      size="sm"
      disabled={disabled}
      onClick={(event) => {
        if (action === "change") press()
        else pressWithSession(event.currentTarget)
      }}
    >
      {t(`roadmaps.sharedLists.${action}`)}{" "}
      <span className="sr-only">{localise(entry.name, language)}</span>
    </Button>
  )
}
