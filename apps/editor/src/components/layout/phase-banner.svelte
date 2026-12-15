<script lang="ts">
  import { X } from "@lucide/svelte"

  import { Badge } from "@/components/ui/badge"
  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  import { useAppInfo } from "./app-info"
  import PageContainer from "./page-container.svelte"
  import { textLinkClasses } from "./text-link-classes"

  export interface PhaseBannerProps {
    /** The banner was dismissed, and its button has gone with it. */
    onDismiss: () => void
  }

  /**
   * DHCW's phase banner: a tag naming the service's phase and a sentence inviting
   * feedback, then a button that dismisses it (STY-065 S8). Dismissed, it stays away
   * while the app stays loaded, on every page: nothing is stored, so loading the app
   * again shows it. The link appears only when a feedback address is configured, and
   * opens in a new tab, since leaving the app would end the session held in memory.
   */
  const { onDismiss }: PhaseBannerProps = $props()
  const { t } = useTranslation()
  const appInfo = useAppInfo()
  let dismissed = $state(false)
</script>

{#if !dismissed}
  <div data-slot="phase-banner" class="border-b">
    <PageContainer class="flex items-center gap-x-3 py-1.5 text-body-xs">
      <Badge variant="info">{t("layout.phase.tag")}</Badge>
      <p class="min-w-0 flex-1 text-pretty">
        {t("layout.phase.text")}
        {#if appInfo.feedbackUrl}
          <!-- eslint-disable svelte/no-navigation-without-resolve -- external https URL from AppInfo -->
          <a
            href={appInfo.feedbackUrl}
            target="_blank"
            rel="noopener noreferrer"
            class={textLinkClasses}
          >
            <!-- eslint-enable svelte/no-navigation-without-resolve -->
            {t("layout.phase.feedback")}
            <span class="sr-only">{t("layout.opensInNewTab")}</span>
          </a>
        {/if}
      </p>
      <!-- Its icon ends where the header's last control does. -->
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("common.dismiss")}
        class="-mr-2 self-start"
        onclick={() => {
          dismissed = true
          onDismiss()
        }}
      >
        <X aria-hidden="true" />
      </Button>
    </PageContainer>
  </div>
{/if}
