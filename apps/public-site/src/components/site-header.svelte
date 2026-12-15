<script lang="ts">
  import Menu from "@lucide/svelte/icons/menu"
  import X from "@lucide/svelte/icons/x"
  import logoImage from "../assets/dhcw-logo.png"
  import { useLanguage, useStrings } from "../i18n"
  import { resolvePath } from "../lib/router.svelte"
  import type { OrgFilter } from "../lib/types"
  import FilterChip from "./filter-chip.svelte"
  import FilterStrip from "./filter-strip.svelte"
  import LanguageToggle from "./language-toggle.svelte"

  /**
   * Brand header: NHS Wales Blue bar with the DHCW logo (linking to all
   * roadmaps), in-page navigation on product pages, the organisation filter
   * while one is set, and the language toggle. Below `lg` the section links
   * move into a menu button, so the filter chip and language toggle fit on one
   * line; below `sm` the filter goes on a line of its own. It's fixed to the
   * top, except on short screens (such as 400% zoom), where it scrolls away
   * with the page instead of covering it. It stays out of the flow either way,
   * so the space below it still lines up.
   */
  interface Props {
    filter: OrgFilter
    showSectionLinks?: boolean
  }

  const { filter, showSectionLinks = false }: Props = $props()
  const language = useLanguage()
  const strings = useStrings()
  let mobileMenuOpen = $state(false)
  const home = $derived(resolvePath(language.lang, null, filter))
</script>

<header
  class="fixed inset-x-0 top-0 z-50 bg-nhs-wales-blue text-white shadow-md short:absolute"
>
  <div
    class="mx-auto flex max-w-content items-center justify-between gap-4 px-4 py-3 sm:px-6"
  >
    <a href={home} class="flex items-center" aria-label={strings.site.homeLink}>
      <img
        src={logoImage}
        alt={strings.site.organisation}
        class="h-12 w-auto object-contain sm:h-16"
      />
    </a>

    <div class="flex items-center gap-3">
      {#if showSectionLinks}
        <nav aria-label={strings.header.sectionsNav} class="hidden lg:block">
          <ul class="flex items-center gap-2">
            <li>
              <a
                href="#about"
                class="rounded-sm px-3 py-2 text-sm font-medium transition-colors hover:bg-white hover:text-nhs-wales-blue"
              >
                {strings.header.about}
              </a>
            </li>
            <li>
              <a
                href="#roadmap"
                class="rounded-sm px-3 py-2 text-sm font-medium transition-colors hover:bg-white hover:text-nhs-wales-blue"
              >
                {strings.header.roadmap}
              </a>
            </li>
          </ul>
        </nav>
      {/if}

      {#if filter.org}
        <FilterChip org={filter.org} />
      {/if}
      <LanguageToggle />

      {#if showSectionLinks}
        <button
          type="button"
          onclick={() => {
            mobileMenuOpen = !mobileMenuOpen
          }}
          aria-expanded={mobileMenuOpen}
          aria-controls="mobile-nav"
          class="rounded-sm p-2 transition-colors hover:bg-white/15 lg:hidden"
        >
          <span class="sr-only">
            {mobileMenuOpen
              ? strings.header.closeMenu
              : strings.header.openMenu}
          </span>
          {#if mobileMenuOpen}
            <X class="h-6 w-6" aria-hidden="true" />
          {:else}
            <Menu class="h-6 w-6" aria-hidden="true" />
          {/if}
        </button>
      {/if}
    </div>
  </div>

  {#if filter.org}
    <FilterStrip org={filter.org} />
  {/if}

  {#if mobileMenuOpen && showSectionLinks}
    <nav
      id="mobile-nav"
      aria-label={strings.header.sectionsNav}
      class="border-t border-white/20 px-4 pb-4 lg:hidden"
    >
      <ul class="flex flex-col gap-1 pt-2">
        <li>
          <a
            href="#about"
            onclick={() => {
              mobileMenuOpen = false
            }}
            class="block rounded-sm px-3 py-2 font-medium transition-colors hover:bg-white hover:text-nhs-wales-blue"
          >
            {strings.header.about}
          </a>
        </li>
        <li>
          <a
            href="#roadmap"
            onclick={() => {
              mobileMenuOpen = false
            }}
            class="block rounded-sm px-3 py-2 font-medium transition-colors hover:bg-white hover:text-nhs-wales-blue"
          >
            {strings.header.roadmap}
          </a>
        </li>
      </ul>
    </nav>
  {/if}
</header>
