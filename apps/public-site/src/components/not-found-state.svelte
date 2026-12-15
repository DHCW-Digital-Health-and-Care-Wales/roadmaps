<script lang="ts">
  import {
    catalogues,
    supportedLanguages,
    useLanguage,
    useStrings,
  } from "../i18n"
  import { resolvePath } from "../lib/router.svelte"
  import ArrowLink from "./arrow-link.svelte"

  /**
   * An empty `slug` gives the generic message for the prerendered 404.html, in
   * both languages because the page can't tell which was asked for without
   * JavaScript.
   */
  interface Props {
    slug: string
  }

  const { slug }: Props = $props()
  const language = useLanguage()
  const strings = useStrings()
</script>

<section class="bg-surface-subtle px-4 pt-6 pb-16 sm:px-6">
  <div class="mx-auto max-w-content">
    <h1 tabindex="-1" class="text-3xl font-bold text-heading">
      {#if slug}
        {strings.notFound.heading}
      {:else}
        <span lang="cy">{catalogues.cy.notFound.heading}</span> /
        <span lang="en">{catalogues.en.notFound.heading}</span>
      {/if}
    </h1>
    {#if slug}
      <p class="mt-4 max-w-3xl text-lg leading-relaxed text-ink-900">
        {strings.notFound.body({ slug })}
      </p>
      <ArrowLink href={resolvePath(language.lang, null)} class="mt-6">
        {strings.site.viewAllRoadmaps}
      </ArrowLink>
    {:else}
      {#each supportedLanguages as value (value)}
        <div lang={value} class="mt-8">
          <p class="max-w-3xl text-lg leading-relaxed text-ink-900">
            {catalogues[value].notFound.generic}
          </p>
          <ArrowLink
            href={resolvePath(value, null)}
            clientSide={false}
            class="mt-6"
          >
            {catalogues[value].site.viewAllRoadmaps}
          </ArrowLink>
        </div>
      {/each}
    {/if}
  </div>
</section>
