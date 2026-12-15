<script lang="ts">
  import { useStrings } from "../i18n"
  import type { RoadmapMeta } from "../lib/types"
  import ContentText from "./content-text.svelte"

  /**
   * "Our value" section, placed directly beneath the intro (which holds "Our
   * vision"). Copy comes from the product's "Service description" column on the
   * Google Sheet's roadmap list; the section is hidden when it is empty.
   */
  interface Props {
    meta: RoadmapMeta
  }

  const { meta }: Props = $props()
  const strings = useStrings()
</script>

{#if meta.serviceDescription.en}
  <section
    id="service-description"
    aria-labelledby="service-description-heading"
    class="page-section bg-surface"
  >
    <div class="mx-auto max-w-content">
      <h2
        id="service-description-heading"
        class="text-2xl font-bold text-heading"
      >
        {strings.roadmap.value}
      </h2>
      <p
        class="mt-4 max-w-3xl text-lg leading-relaxed whitespace-pre-line text-ink-900"
      >
        <ContentText value={meta.serviceDescription} />
      </p>
    </div>
  </section>
{/if}
