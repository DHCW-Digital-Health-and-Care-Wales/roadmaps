<script lang="ts">
  import { Languages } from "@lucide/svelte"

  import { Button } from "@/components/ui/button"
  import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
  } from "@/components/ui/dropdown-menu"
  import {
    languageEndonyms,
    storeLanguagePreference,
    supportedLanguages,
    useTranslation,
    type Language,
  } from "@/i18n"

  /** Lists each language by its endonym; switching applies at once and is remembered. */
  const translation = useTranslation()
  const current = $derived(translation.language)

  // Re-selecting the current language still records it as an explicit choice.
  function selectLanguage(language: Language) {
    storeLanguagePreference(language)
    if (language !== current) {
      void translation.i18n.changeLanguage(language)
    }
  }
</script>

<DropdownMenu>
  <DropdownMenuTrigger>
    {#snippet child({ props })}
      <!-- 32px below `sm`, as the header's other buttons, so the brand keeps its name. -->
      <Button
        {...props}
        variant="header"
        class="max-md:w-10 max-md:px-0 max-sm:h-8 max-sm:w-8"
      >
        <Languages aria-hidden="true" />
        <!--
          Accessible name "Language English": it includes the visible endonym.
          Below `md` the endonym is visually hidden but stays in the accessible name.
        -->
        <span class="sr-only">{translation.t("language.label")}</span>
        <span lang={current} class="max-md:sr-only">
          {languageEndonyms[current]}
        </span>
      </Button>
    {/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent align="end" class="w-auto">
    <DropdownMenuGroup>
      <DropdownMenuLabel>{translation.t("language.label")}</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={current}>
        {#each supportedLanguages as language (language)}
          <DropdownMenuRadioItem
            value={language}
            lang={language}
            closeOnClick
            onSelect={() => {
              selectLanguage(language)
            }}
          >
            {languageEndonyms[language]}
          </DropdownMenuRadioItem>
        {/each}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  </DropdownMenuContent>
</DropdownMenu>
