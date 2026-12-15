<script lang="ts">
  import { useLanguage, useStrings } from "../i18n"
  import { INFO_PAGES } from "../lib/info-pages"
  import type { InfoPageId } from "../lib/router"
  import { resolvePath } from "../lib/router.svelte"
  import ArrowLink from "../components/arrow-link.svelte"

  /**
   * The accessibility statement or privacy note, on a page of its own: the
   * heading in a grey band that continues from the phase banner, as on the
   * other pages, then the text and a link to all roadmaps. The link isn't a back
   * link, as visitors may arrive here from anywhere.
   */
  interface Props {
    page: InfoPageId
  }

  const { page }: Props = $props()
  const language = useLanguage()
  const strings = useStrings()
  const info = $derived(INFO_PAGES[page](strings))
  const home = $derived(resolvePath(language.lang, null))
</script>

<div class="page-intro">
  <h1
    tabindex="-1"
    class="mx-auto max-w-content text-3xl font-bold text-heading"
  >
    {info.heading}
  </h1>
</div>
<div class="page-body">
  <div class="mx-auto max-w-content">
    <div class="max-w-3xl space-y-4 leading-relaxed text-ink-900">
      {#each info.paragraphs as paragraph (paragraph)}
        <p>{paragraph}</p>
      {/each}
    </div>
    <ArrowLink href={home} class="mt-8">
      {strings.site.viewAllRoadmaps}
    </ArrowLink>
  </div>
</div>
