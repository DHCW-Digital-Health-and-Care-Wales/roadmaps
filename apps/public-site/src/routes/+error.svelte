<script lang="ts">
  import NotFoundState from "../components/not-found-state.svelte"
  import PageHead from "../components/page-head.svelte"
  import { useLanguage } from "../i18n"
  import { useSiteState } from "../lib/router.svelte"
  import { notFoundPageMeta } from "../lib/site-meta"

  /**
   * Error fallback for missing routes in `vite dev` and `vite preview`.
   * Without JavaScript (`!site.hasJs`), renders the bilingual not-found view to
   * match GitHub Pages' static `404.html`; once hydrated in the browser, names
   * the requested slug in the URL's language.
   */
  const language = useLanguage()
  const site = useSiteState()
  const slug = $derived(site.hasJs && site.route.slug ? site.route.slug : "")
  const meta = $derived(notFoundPageMeta(language.lang, slug))
</script>

<PageHead {meta} />
<NotFoundState {slug} />
