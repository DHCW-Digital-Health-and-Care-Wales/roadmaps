<script lang="ts">
  import { resolve } from "$app/paths"

  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  import { provideAppInfo, type AppInfo } from "./app-info"
  import AppShell, { type NavigationForm } from "./app-shell.svelte"
  import LanguageSwitcher from "./language-switcher.svelte"

  interface Props {
    appInfo?: AppInfo | undefined
    unpublishedRoadmaps?: number | undefined
    showAccount?: boolean | undefined
  }

  const {
    appInfo = { version: "test" },
    unpublishedRoadmaps = 0,
    showAccount = false,
  }: Props = $props()

  provideAppInfo(() => appInfo)
  const { t } = useTranslation()
</script>

<AppShell {unpublishedRoadmaps}>
  {#snippet headerActions()}
    {#if showAccount}
      <span role="status">Connected</span>
    {/if}
    <LanguageSwitcher />
    {#if showAccount}
      <Button variant="header" size="sm">{t("layout.account")}</Button>
    {/if}
  {/snippet}
  {#snippet navigationSearch(form: NavigationForm, openNavigation: () => void)}
    {#if form === "rail"}
      <Button variant="header" size="icon" onclick={openNavigation}>
        Search
      </Button>
    {:else}
      <input type="search" aria-label="Search roadmaps" />
    {/if}
  {/snippet}
  {#snippet navigation(form: NavigationForm)}
    <a href={resolve("/")}>
      <span class={form === "rail" ? "sr-only" : undefined}>
        All roadmaps
      </span>
    </a>
    <a href={resolve("/families")}>
      <span class={form === "rail" ? "sr-only" : undefined}>
        Families, categories and organisations
      </span>
    </a>
  {/snippet}
  <p>Page body</p>
</AppShell>
