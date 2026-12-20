import { type Ref, useState } from "react"
import { useTranslation } from "react-i18next"

import { type DetailLine, keptDetails } from "@/domain/roadmap/item-details"
import { useLanguage } from "@/i18n"

import { DetailList } from "../components/detail-list"
import { showEnglishDetails } from "../localise-details"
import { identify, type EditorLine } from "./details-outline"
import { DetailsEditor } from "./details-outline-editor"
import { OpeningField } from "./opening-field"

export interface DetailsFieldProps {
  label: string
  /** The item's details as the form opened, each at the level it shows at. */
  initial: readonly DetailLine[]
  /**
   * The item's details as the card listed them when the form opened, which the field
   * shows until it is first opened (S17): a list read deeper than three levels shows at
   * the third only then (D12). `null` once the form holds other details than it opened
   * on, which the field then shows, however it is drawn again.
   */
  asListed: readonly DetailLine[] | null
  /**
   * Called with the details confirming the form would keep, whenever they change: those
   * written, a detail with no text left out (S5, S10).
   */
  onChange: (details: readonly DetailLine[]) => void
  /** What is wrong with the details, as an instruction (STY-155 S2). */
  error?: string | undefined
  /** The field's button, which the form focuses when the details keep it open. */
  ref?: Ref<HTMLButtonElement> | undefined
}

const BLANK: DetailLine = { text: "", level: 0 }

/** The list always holds a detail to write in: an empty one, when it holds no other (D19). */
function orBlank(lines: readonly EditorLine[]): EditorLine[] {
  return lines.length > 0 ? [...lines] : [identify(BLANK)]
}

/**
 * An item's details in its edit form (STY-039): shut, they show as the card lists them
 * beside "Change details", or "Add details" for none (S17); open, they are an outline
 * written like a document (editor A, D10): a line of text each, indented as it will
 * read, with buttons under the list that act on the detail being written. Shutting
 * keeps what is written, as confirming the form does.
 */
export function DetailsField({
  label,
  initial,
  asListed,
  onChange,
  error,
  ref,
}: DetailsFieldProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [lines, setLines] = useState(() => orBlank(initial.map(identify)))
  const [current, setCurrent] = useState(() => lines[0]?.id ?? 0)
  const [opened, setOpened] = useState(false)
  const kept = opened || !asListed ? keptDetails(lines) : asListed

  return (
    <OpeningField
      ref={ref}
      label={label}
      subject={t("roadmaps.edit.details.subject")}
      error={error}
      summary={
        kept.length > 0 ? (
          <DetailList details={showEnglishDetails(kept, language)} />
        ) : null
      }
      none={t("roadmaps.edit.details.none")}
      hint={t("roadmaps.edit.details.hint")}
      onShut={() => {
        // What confirming the form would keep, now shown as the field's details.
        const settled = orBlank(keptDetails(lines))
        setLines(settled)
        if (!settled.some(({ id }) => id === current)) {
          setCurrent(settled[0]?.id ?? 0)
        }
      }}
    >
      {() => (
        <DetailsEditor
          lines={lines}
          current={current}
          onOpened={() => {
            setOpened(true)
          }}
          onSelect={setCurrent}
          onApply={(next, selected) => {
            const shown = orBlank(next)
            setLines(shown)
            setCurrent(
              shown.some(({ id }) => id === selected)
                ? selected
                : (shown[0]?.id ?? 0),
            )
            onChange(keptDetails(shown))
          }}
        />
      )}
    </OpeningField>
  )
}
