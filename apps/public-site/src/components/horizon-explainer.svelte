<script lang="ts">
  import { useStrings } from "../i18n"
  import { placementHeadingId } from "../lib/roadmap-helpers"
  import type { View } from "../lib/router"
  import { HORIZON_IDS } from "../lib/types"

  const horizonLink =
    "text-action underline underline-offset-4 hover:decoration-2"
  const headingId = "horizons-explainer-heading"

  /**
   * Plain-English explainer of what Now, Next and Later mean, plus a note that
   * the work has no dates and its order isn't a priority list. The cards view
   * shows the horizons as a quiet three-column strip with the note below; the
   * list view puts the note first and the horizons in a plain list. Each
   * horizon name links to its section further down the page.
   */
  interface Props {
    view: View
  }

  const { view }: Props = $props()
  const strings = useStrings()
</script>

<section
  aria-labelledby={headingId}
  class="page-section {view === 'list' ? 'bg-surface' : 'bg-surface-subtle'}"
>
  <div class="mx-auto max-w-content">
    <h2 id={headingId} class="text-2xl font-bold text-heading">
      {strings.roadmap.horizonsHeading}
    </h2>

    {#if view === "list"}
      <div class="max-w-3xl">
        <p class="mt-4 leading-relaxed text-ink-700">
          {strings.roadmap.horizonNote}
        </p>
        <dl class="mt-6 divide-y divide-border border-y border-border">
          {#each HORIZON_IDS as id (id)}
            <div class="py-3">
              <dt class="text-lg font-bold">
                <a href={`#${placementHeadingId(id)}`} class={horizonLink}>
                  {strings.horizons[id].label}
                </a>
              </dt>
              <dd class="mt-1 leading-relaxed text-ink-900">
                {strings.horizons[id].definition}
              </dd>
            </div>
          {/each}
        </dl>
      </div>
    {:else}
      <dl class="mt-4 grid gap-x-8 gap-y-3 md:grid-cols-3">
        {#each HORIZON_IDS as id (id)}
          <div>
            <dt class="font-bold">
              <a href={`#${placementHeadingId(id)}`} class={horizonLink}>
                {strings.horizons[id].label}
              </a>
            </dt>
            <dd class="mt-1 leading-relaxed text-ink-700">
              {strings.horizons[id].definition}
            </dd>
          </div>
        {/each}
      </dl>

      <p class="mt-4 max-w-3xl leading-relaxed text-ink-700">
        {strings.roadmap.horizonNote}
      </p>
    {/if}
  </div>
</section>
