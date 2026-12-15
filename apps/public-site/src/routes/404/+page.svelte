<script lang="ts">
  import NotFoundState from "../../components/not-found-state.svelte"
  import PageHead from "../../components/page-head.svelte"
  import { useLanguage } from "../../i18n"
  import { useSiteState } from "../../lib/router.svelte"
  import { notFoundPageMeta } from "../../lib/site-meta"

  /**
   * Prerendered static `dist/404.html` served by GitHub Pages for missing URLs.
   * Prerenders bilingual Welsh / English with `<meta name="robots" content="noindex" />`
   * and no canonical link; when hydrated in the browser at a missing path like
   * `/en/nope/`, upgrades to the language-specific message for that slug.
   */
  const language = useLanguage()
  const site = useSiteState()
  const slug = $derived(site.hasJs && site.route.slug ? site.route.slug : "")
  const meta = $derived(notFoundPageMeta(language.lang, slug))
</script>

<PageHead {meta} />
<NotFoundState {slug} />
