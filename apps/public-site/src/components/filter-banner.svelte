<script lang="ts">
  import { useLanguage, useStrings } from "../i18n"
  import {
    countItems,
    includesAllWales,
    itemsStatus,
  } from "../lib/roadmap-helpers"
  import { setOrgFilter } from "../lib/router.svelte"
  import { NO_ORG_FILTER, type OrgFilter, type Roadmap } from "../lib/types"
  import Sentence from "./sentence.svelte"

  /**
   * Under a filtered roadmap's intro: how many items are shown, and a button to
   * show them all again.
   */
  interface Props {
    roadmap: Roadmap
    filter: OrgFilter
  }

  const { roadmap, filter }: Props = $props()
  const strings = useStrings()
  const language = useLanguage()
  const status = $derived(
    itemsStatus(countItems(roadmap, filter), filter, strings, language.lang, {
      withAllWales: false,
    }),
  )

  function showAll() {
    void setOrgFilter(NO_ORG_FILTER)
    // The banner goes, so move focus to the page heading.
    document.getElementById("roadmap-title")?.focus()
  }
</script>

{#if filter.org}
  <div
    class="mt-6 max-w-3xl rounded-card border border-l-4 border-border border-l-action bg-surface p-4"
  >
    <p class="font-bold text-heading">
      <Sentence parts={status} />
    </p>
    <p class="mt-1 text-sm text-ink-700">
      {#if includesAllWales(filter)}{`${strings.roadmap.includesAllWales} `}{/if}{strings
        .roadmap.filterHelp}
    </p>
    <button
      type="button"
      onclick={showAll}
      class="mt-3 text-sm font-medium text-action underline underline-offset-4 hover:decoration-2"
    >
      {strings.roadmap.showAllItems}
    </button>
  </div>
{/if}
