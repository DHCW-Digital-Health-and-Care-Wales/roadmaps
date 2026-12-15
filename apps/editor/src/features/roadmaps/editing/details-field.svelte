<script lang="ts">
  import { untrack } from "svelte"

  import { type DetailLine, keptDetails } from "@/domain/roadmap/item-details"
  import { useLanguage, useTranslation } from "@/i18n"

  import DetailList from "../components/detail-list.svelte"
  import { showEnglishDetails } from "../localise-details"
  import DetailsEditor from "./details-editor.svelte"
  import { type EditorLine, identify } from "./details-outline"
  import OpeningField from "./opening-field.svelte"

  interface DetailsFieldProps {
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
    ref?: HTMLButtonElement | null | undefined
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
  let {
    label,
    initial,
    asListed,
    onChange,
    error,
    ref = $bindable(null),
  }: DetailsFieldProps = $props()

  const translation = useTranslation()
  const language = useLanguage()
  let lines = $state.raw<EditorLine[]>(
    untrack(() => orBlank(initial.map(identify))),
  )
  let current = $state<number>(untrack(() => lines[0]?.id ?? 0))
  let opened = $state(false)
  const kept = $derived(opened || !asListed ? keptDetails(lines) : asListed)
</script>

{#snippet detailSummary()}
  <DetailList details={showEnglishDetails(kept, language.current)} />
{/snippet}

<OpeningField
  bind:ref
  {label}
  subject={translation.t("roadmaps.edit.details.subject")}
  {error}
  summary={kept.length > 0 ? detailSummary : null}
  none={translation.t("roadmaps.edit.details.none")}
  hint={translation.t("roadmaps.edit.details.hint")}
  onShut={() => {
    // What confirming the form would keep, now shown as the field's details.
    const settled = orBlank(keptDetails(lines))
    lines = settled
    if (!settled.some(({ id }) => id === current)) {
      current = settled[0]?.id ?? 0
    }
  }}
>
  <DetailsEditor
    {lines}
    {current}
    onOpened={() => {
      opened = true
    }}
    onSelect={(id: number) => {
      current = id
    }}
    onApply={(next: readonly EditorLine[], selectedId: number) => {
      const shown = orBlank(next)
      lines = shown
      current = shown.some(({ id }) => id === selectedId)
        ? selectedId
        : (shown[0]?.id ?? 0)
      onChange(keptDetails(shown))
    }}
  />
</OpeningField>
