<script lang="ts">
  import type { PageMeta } from "../lib/site-meta"

  interface Props {
    meta: PageMeta
    /** Optional `<noscript>` meta refresh target (used at the site root). */
    noscriptRedirect?: string | undefined
  }

  const { meta, noscriptRedirect }: Props = $props()
</script>

<svelte:head>
  {#if noscriptRedirect}
    <noscript>
      <meta http-equiv="refresh" content={`0; url=${noscriptRedirect}`} />
    </noscript>
  {/if}
  <title>{meta.title}</title>
  <meta name="description" content={meta.description} />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content={meta.siteName} />
  <meta property="og:title" content={meta.title} />
  <meta property="og:description" content={meta.description} />
  <meta property="og:image" content={meta.image} />
  <meta property="og:locale" content={meta.locale} />
  <meta property="og:locale:alternate" content={meta.alternateLocale} />
  <meta name="twitter:card" content="summary" />
  {#if meta.url}
    <meta property="og:url" content={meta.url} />
    <link rel="canonical" href={meta.url} />
  {:else}
    <meta name="robots" content="noindex" />
  {/if}
  {#each meta.alternates as [hreflang, href] (hreflang)}
    <link rel="alternate" {hreflang} {href} />
  {/each}
  {#if meta.json}
    <link rel="alternate" type="application/json" href={meta.json} />
  {/if}
</svelte:head>
