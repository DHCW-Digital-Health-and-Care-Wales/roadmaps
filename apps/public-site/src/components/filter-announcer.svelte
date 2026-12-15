<script lang="ts">
  import { useLanguage, useStrings } from "../i18n"
  import { countItems, itemsStatus } from "../lib/roadmap-helpers"
  import { sameOrgFilter } from "../lib/router"
  import { useSiteState } from "../lib/router.svelte"
  import type { OrgFilter, Roadmap } from "../lib/types"
  import Sentence from "./sentence.svelte"

  /**
   * A hidden live region that says how many items are shown whenever the filter
   * changes. Always in the page and empty at first, so screen readers announce
   * the changes but not the page load (including direct loads of filtered URLs).
   */
  interface Props {
    roadmap: Roadmap
    filter: OrgFilter
  }

  const { roadmap, filter }: Props = $props()
  const strings = useStrings()
  const language = useLanguage()
  const site = useSiteState()

  let initialFilter: OrgFilter | null = null
  let hasChanged = $state(false)

  $effect.pre(() => {
    if (!site.hasJs) return
    if (initialFilter === null) {
      initialFilter = filter
    } else if (!hasChanged && !sameOrgFilter(initialFilter, filter)) {
      hasChanged = true
    }
  })

  const announcement = $derived(
    hasChanged
      ? itemsStatus(countItems(roadmap, filter), filter, strings, language.lang)
      : null,
  )
</script>

<p role="status" class="sr-only">
  {#if announcement !== null}<Sentence parts={announcement} />{/if}
</p>
