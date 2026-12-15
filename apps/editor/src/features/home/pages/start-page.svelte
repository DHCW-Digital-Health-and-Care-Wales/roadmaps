<script lang="ts">
  import { PencilLine } from "@lucide/svelte"

  import InsetText from "@/components/layout/inset-text.svelte"
  import {
    Alert,
    AlertContent,
    AlertDescription,
    AlertTitle,
  } from "@/components/ui/alert"
  import ConnectButton from "@/features/auth/components/connect-button.svelte"
  import { usePendingChanges } from "@/features/roadmaps/editing/pending-changes-context.svelte.ts"
  import { useTranslation } from "@/i18n"

  const TITLE_ID = "start-title"

  /**
   * The signed-out start page, a plain DHCW start page: what the app is, where its data
   * comes from, Connect, and what Connect needs. Why the last attempt failed is the shell's
   * page notice, above the heading (`AuthNotice`). Changes kept at Disconnect are said to
   * be waiting (STY-025 S14).
   */
  const translation = useTranslation()
  const snapshot = usePendingChanges()
  const waiting = $derived(snapshot.current.changes.size)
</script>

<section aria-labelledby={TITLE_ID}>
  <h1 id={TITLE_ID} class="text-heading-xl text-pretty">
    {translation.t("common.appName")}
  </h1>
  <p class="mt-4 max-w-2xl text-heading-s font-normal text-pretty">
    {translation.t("landing.tagline")}
  </p>

  {#if waiting > 0}
    <Alert role="note" variant="info" class="mt-6 max-w-2xl">
      <PencilLine aria-hidden="true" />
      <AlertContent>
        <AlertTitle>
          {translation.t("roadmaps.waiting.title", { count: waiting })}
        </AlertTitle>
        <AlertDescription>
          {translation.t("roadmaps.waiting.description")}
        </AlertDescription>
      </AlertContent>
    </Alert>
  {/if}

  <InsetText class="mt-6">{translation.t("landing.source")}</InsetText>

  <ConnectButton class="mt-6 w-full sm:w-auto" />
  <p class="mt-4 max-w-2xl text-body-xs text-pretty text-muted-foreground">
    {translation.t("landing.accessNote")}
  </p>
</section>
