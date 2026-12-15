<script lang="ts">
  import ListFilter from "@lucide/svelte/icons/list-filter"
  import X from "@lucide/svelte/icons/x"
  import { useLanguage, useStrings } from "../i18n"
  import type { Organisation } from "../lib/types"
  import ContentText from "./content-text.svelte"
  import { clearHeaderFilter, openHeaderFilter } from "./header-filter-actions"
  import Sentence from "./sentence.svelte"

  /**
   * In the header from `sm` up while filtered: the organisation's short name,
   * which opens the filter, and a button to clear it.
   */
  interface Props {
    org: Organisation
  }

  const { org }: Props = $props()
  const language = useLanguage()
  const strings = useStrings()
  const shortSentence = $derived(
    strings.filter.filteredByOrganisation({
      organisation: language.localiseMarked(org.shortName),
    }),
  )
</script>

<div class="hidden sm:block">
  <div
    class="inline-flex items-center rounded-full border border-white/40 text-sm"
  >
    <button
      type="button"
      onclick={openHeaderFilter}
      class="inline-flex items-center gap-1.5 rounded-l-full py-1 pr-2 pl-3 font-medium whitespace-nowrap hover:bg-white/15"
    >
      <ListFilter aria-hidden="true" class="h-4 w-4 shrink-0" />
      <span class="sr-only"><Sentence parts={shortSentence} /></span>
      <span aria-hidden="true"><ContentText value={org.shortName} /></span>
    </button>
    <button
      type="button"
      onclick={clearHeaderFilter}
      aria-label={strings.filter.clearFilter}
      title={strings.filter.clearFilter}
      class="rounded-r-full border-l border-white/40 py-1.5 pr-2 pl-1.5 hover:bg-white/15"
    >
      <X aria-hidden="true" class="h-4 w-4" />
    </button>
  </div>
</div>
