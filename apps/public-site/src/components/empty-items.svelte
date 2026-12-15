<script lang="ts">
  import { useLanguage, useStrings } from "../i18n"
  import { focusCard, keepInPlace } from "../lib/focus"
  import { emptyText, hiddenCount } from "../lib/roadmap-helpers"
  import { setOrgFilter } from "../lib/router.svelte"
  import { NO_ORG_FILTER, type OrgFilter } from "../lib/types"
  import Sentence from "./sentence.svelte"

  /**
   * What a section or horizon with no items to show says. When the filter hides
   * its items, a button shows them all again, keeping the section where it is on
   * screen and moving focus to its first item, which takes the button's place.
   */
  interface Props {
    filter: OrgFilter
    /** The number of items before filtering. */
    total: number
    /** The heading that labels the section (`aria-labelledby`). */
    headingId: string
    class?: string
  }

  const { filter, total, headingId, class: className = "" }: Props = $props()
  const strings = useStrings()
  const language = useLanguage()
  const hidden = $derived(hiddenCount(filter, total))
  const message = $derived(emptyText(filter, total, strings, language.lang))

  function showHidden() {
    const section =
      document.querySelector(`[aria-labelledby="${headingId}"]`) ?? undefined
    keepInPlace(section, () => {
      void setOrgFilter(NO_ORG_FILTER)
    })
    focusCard(section?.querySelector("[data-filter-card]") ?? undefined)
  }
</script>

<div class={`text-ink-700 ${className}`.trim()}>
  <p><Sentence parts={message} /></p>
  {#if hidden > 0}
    <button
      type="button"
      onclick={showHidden}
      class="mt-2 text-sm font-medium text-action underline underline-offset-4 hover:decoration-2"
    >
      {strings.roadmap.showHiddenItems(hidden)}
    </button>
  {/if}
</div>
