<script lang="ts">
  import ContentText from "../components/content-text.svelte"
  import Sentence from "../components/sentence.svelte"
  import { slot, srOnly, useLanguage, useStrings } from "../i18n"
  import { useSiteState } from "../lib/router.svelte"

  const language = useLanguage()
  const strings = useStrings()
  const site = useSiteState()
</script>

{#snippet licenceLink()}
  <a href="https://example.org/licence">{strings.footer.contentLicenceName}</a>
{/snippet}

<p data-testid="route">{language.lang} {language.route.slug ?? ""}</p>
<p data-testid="back-to-top">{strings.site.backToTop}</p>
<p data-testid="ctx-back-to-top">{language.strings.site.backToTop}</p>
<p data-testid="site-state">
  {site.hasJs ? "js" : "no-js"}:{site.view}:{site.filter.org?.id ??
    "none"}:{site.filter.includeNational ? "all" : "only"}
</p>
<p data-testid="content-fallback">
  <ContentText value={{ en: "Board", cy: "" }} />
</p>
<p data-testid="content-welsh">
  <ContentText value={{ en: "Wales", cy: "Cymru" }} />
</p>
<p data-testid="sentence-details">
  <Sentence
    parts={strings.roadmap.detailsFor({
      title: language.localiseMarked({ en: "Card title", cy: "" }),
      hidden: srOnly,
    })}
  />
</p>
<p data-testid="sentence-slot">
  <Sentence
    parts={strings.footer.contentLicence({ licence: slot(licenceLink) })}
  />
</p>
