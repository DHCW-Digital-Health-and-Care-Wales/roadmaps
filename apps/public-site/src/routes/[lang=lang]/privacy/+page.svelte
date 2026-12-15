<script lang="ts">
  import PageHead from "../../../components/page-head.svelte"
  import { useLanguage } from "../../../i18n"
  import { infoPageMeta } from "../../../lib/site-meta"
  import InfoPage from "../../../pages/info-page.svelte"

  const language = useLanguage()
  const meta = $derived(infoPageMeta(language.lang, "privacy"))
</script>

<PageHead {meta} />
<InfoPage page="privacy" />
