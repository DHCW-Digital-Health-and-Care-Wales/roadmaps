<script lang="ts">
  import { untrack, type Snippet } from "svelte"
  import { useStrings } from "../i18n"
  import { ANNOUNCE_DELAY_MS } from "./search-bar"

  /**
   * The search field, any `children` (the organisation filter), then a live
   * count of matching roadmaps from `status`. A change of query is only
   * announced once typing pauses; other changes are announced straight away.
   */
  interface Props {
    query?: string
    /** The result count for a query. */
    status: Snippet<[string]>
    children?: Snippet | undefined
  }

  let { query = $bindable(""), status, children }: Props = $props()
  const strings = useStrings()
  const id = $props.id()

  // The query the count is for; each keystroke restarts the wait.
  let announcedQuery = $state(untrack(() => query))

  $effect(() => {
    const next = query
    const timer = setTimeout(() => {
      announcedQuery = next
    }, ANNOUNCE_DELAY_MS)
    return () => {
      clearTimeout(timer)
    }
  })
</script>

<div
  role="search"
  aria-label={strings.landing.search}
  class="border-b border-border pb-6"
>
  <label for={id} class="block font-medium text-heading">
    {strings.landing.findProduct}
  </label>
  <p id={`${id}-hint`} class="mt-0.5 text-sm text-ink-700">
    {strings.landing.findProductHint}
  </p>
  <input
    {id}
    aria-describedby={`${id}-hint`}
    type="search"
    autocomplete="off"
    bind:value={query}
    class="mt-1 w-full max-w-sm rounded-sm border-2 border-ink-700 bg-surface px-3 py-2 text-base sm:w-96"
  />
  {#if children}{@render children()}{/if}
  <p role="status" class="mt-4 text-sm text-ink-700">
    {@render status(announcedQuery)}
  </p>
</div>
