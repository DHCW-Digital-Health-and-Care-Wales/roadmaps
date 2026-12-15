<script lang="ts">
  import { onMount } from "svelte"
  import PageHead from "../components/page-head.svelte"
  import { defaultLanguage, resolveLanguage } from "../i18n"
  import { roadmaps } from "../lib/roadmaps"
  import { pathFor, relativePathFor } from "../lib/router"
  import { navigateTo, useSiteState } from "../lib/router.svelte"
  import { landingPageMeta } from "../lib/site-meta"
  import LandingPage from "../pages/landing-page.svelte"

  /**
   * Site root (`/product-roadmaps/`): prerenders the default English landing
   * page with a `<noscript>` refresh to `/en/`, and redirects on mount to the
   * visitor's saved or browser language while preserving query and hash.
   */
  const site = useSiteState()
  const meta = landingPageMeta(defaultLanguage)
  const fallbackTarget = pathFor(defaultLanguage, null)

  onMount(() => {
    const target = `${relativePathFor(resolveLanguage(), null)}${window.location.search}${window.location.hash}`
    void navigateTo(target, { replace: true })
  })
</script>

<PageHead {meta} noscriptRedirect={fallbackTarget} />
<LandingPage {roadmaps} filter={site.filter} />
