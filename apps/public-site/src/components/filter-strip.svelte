<script lang="ts">
  import ListFilter from "@lucide/svelte/icons/list-filter"
  import X from "@lucide/svelte/icons/x"
  import { useLanguage, useStrings } from "../i18n"
  import type { Organisation } from "../lib/types"
  import { clearHeaderFilter, openHeaderFilter } from "./header-filter-actions"
  import Sentence from "./sentence.svelte"

  /**
   * Under the header below `sm` while filtered, in place of FilterChip. One line
   * of height `--filter-strip-height`, which index.css moves the page down by.
   */
  interface Props {
    org: Organisation
  }

  const { org }: Props = $props()
  const language = useLanguage()
  const strings = useStrings()
  const label = $derived(
    strings.filter.filteredBy({
      organisation: language.localiseMarked(org.shortName),
    }),
  )
</script>

<div
  data-filter-strip=""
  class="flex h-(--filter-strip-height) items-center justify-between gap-3 border-t border-white/20 px-4 text-sm sm:hidden"
>
  <button
    type="button"
    onclick={openHeaderFilter}
    class="inline-flex min-w-0 items-center gap-1.5 rounded-sm py-1 text-left font-medium underline underline-offset-4"
  >
    <ListFilter aria-hidden="true" class="h-4 w-4 shrink-0" />
    <span class="truncate"><Sentence parts={label} /></span>
  </button>
  <button
    type="button"
    onclick={clearHeaderFilter}
    aria-label={strings.filter.clearFilter}
    class="inline-flex shrink-0 items-center gap-1 rounded-sm px-2 py-1 font-medium hover:bg-white/15"
  >
    <X aria-hidden="true" class="h-4 w-4" />
    {strings.filter.clear}
  </button>
</div>
