<script lang="ts">
  import PageHead from "../../components/page-head.svelte"
  import { useLanguage } from "../../i18n"
  import { roadmaps } from "../../lib/roadmaps"
  import { useSiteState } from "../../lib/router.svelte"
  import { landingPageMeta } from "../../lib/site-meta"
  import LandingPage from "../../pages/landing-page.svelte"

  const language = useLanguage()
  const site = useSiteState()
  const meta = $derived(landingPageMeta(language.lang))
</script>

<PageHead {meta} />
<LandingPage {roadmaps} filter={site.filter} />
