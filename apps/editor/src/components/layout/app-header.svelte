<script lang="ts">
  import { resolve } from "$app/paths"
  import type { Snippet } from "svelte"

  import dhcwIcon from "@/assets/dhcw/dhcw-icon-white.svg"
  import dhcwLogo from "@/assets/dhcw/nhsw-logo.svg"
  import { useTranslation } from "@/i18n"
  import { WIDER_THAN_A_PHONE } from "@/lib/media-queries"

  import PageContainer from "./page-container.svelte"

  export interface AppHeaderProps {
    /**
     * A control before the logo: the navigation's menu button, where there is a drawer
     * (STY-054 D9). It takes `variant="header"`, as the actions do.
     */
    start?: Snippet | undefined
    /**
     * Controls on the right: the language and the account menu. A button here takes
     * `variant="header"` (the default navy vanishes on the band). The row is tight in
     * Cymraeg at 375px, where the service name must stay on one line beside the menu
     * button, which `tests/e2e/shell.spec.ts` guards: a wider control can push it onto a
     * second or scroll the page sideways.
     */
    actions: Snippet
  }

  /**
   * DHCW's navy header band (the same in both themes), the dashboard shell's top bar, not
   * sticky: the DHCW logo and the service name, which together are the home link, and the
   * shell's controls on the right. Below `sm` it shows the DHCW icon and a short name in
   * place of the full logo and name.
   */
  const { start, actions }: AppHeaderProps = $props()
  const { t } = useTranslation()
  const nameId = $props.id()
</script>

<header class="bg-header text-header-foreground">
  <PageContainer class="flex min-h-16 items-center gap-1 py-3 sm:gap-3">
    {@render start?.()}
    <!--
      Named by the visible name and "home": a name from content would lead with the
      logo's alternative text, and a label that differs from the shown name fails
      WCAG 2.5.3 (DEF-002). The hidden name is not in it.
      -ml-1 lines the logo up with the page content (the padding is the focus ring's room).
    -->
    <a
      href={resolve("/")}
      aria-labelledby={nameId}
      class="-ml-1 flex min-w-0 items-center gap-2 rounded-lg border border-transparent p-1 outline-none focus-visible:focus-ring sm:gap-3"
    >
      <picture class="flex shrink-0">
        <source media={WIDER_THAN_A_PHONE} srcset={dhcwLogo} />
        <img
          src={dhcwIcon}
          alt={t("layout.logoAlt")}
          class="h-8 w-auto sm:h-10 md:h-12"
        />
      </picture>
      <span id={nameId} class="min-w-0 text-heading-xs text-balance">
        <span class="sm:hidden">{t("common.shortAppName")}</span>
        <span class="max-sm:hidden">{t("common.headerName")}</span>
        <span class="sr-only">{t("layout.homeSuffix")}</span>
      </span>
    </a>
    <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
      {@render actions()}
    </div>
  </PageContainer>
</header>
