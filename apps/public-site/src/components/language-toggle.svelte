<script lang="ts">
  import {
    languageEndonyms,
    storeLanguagePreference,
    supportedLanguages,
    useLanguage,
    useStrings,
    type Language,
  } from "../i18n"
  import { isPlainClick } from "../lib/plain-click"
  import { relativePathFor } from "../lib/router"
  import { navigateTo, resolvePath, useSiteState } from "../lib/router.svelte"

  /**
   * Language toggle: links to this page in each language, so it works without
   * JavaScript. The current language is conveyed in text and by aria-current,
   * not by colour alone.
   */
  const language = useLanguage()
  const site = useSiteState()
  const strings = useStrings()

  function handleSwitch(event: MouseEvent, option: Language) {
    storeLanguagePreference(option)
    if (!isPlainClick(event)) return
    event.preventDefault()
    const { search, hash } = window.location
    void navigateTo(
      `${relativePathFor(option, language.route.slug)}${search}${hash}`,
      { reset: false },
    )
  }
</script>

<div
  role="group"
  aria-label={strings.site.chooseLanguage}
  class="inline-flex rounded-sm border border-white/40"
>
  {#each supportedLanguages as option (option)}
    {@const isActive = language.lang === option}
    {@const href = resolvePath(option, language.route.slug, site.filter)}
    <a
      {href}
      lang={option}
      hreflang={option}
      onclick={(event: MouseEvent) => {
        handleSwitch(event, option)
      }}
      aria-current={isActive ? "page" : undefined}
      class="relative px-3 py-1.5 text-sm font-medium transition-colors first:rounded-l-sm last:rounded-r-sm focus-visible:z-10 {isActive
        ? 'bg-white text-nhs-wales-blue'
        : 'bg-transparent text-white hover:bg-white/15'}"
    >
      {languageEndonyms[option]}
    </a>
  {/each}
</div>
