<script lang="ts">
  import { resolve } from "$app/paths"
  import { textLinkClasses } from "@/components/layout/text-link-classes"
  import { apiSessionOf } from "@/domain/auth/auth-client"
  import { useTranslation } from "@/i18n"

  import { useAuth } from "../use-auth.svelte.ts"

  /**
   * The way back for someone signed in, on a gate page they reached by a refusal or an
   * invitation (STY-109 D11, STY-112 D16): their roadmaps, or, with no organisation, their
   * account. Nothing for anyone not signed in.
   */
  const translation = useTranslation()
  const auth = useAuth()
  const session = $derived(apiSessionOf(auth.state))
</script>

{#if session}
  {#if session.memberships.length > 0}
    <a href={resolve("/")} class={textLinkClasses}>
      {translation.t("signIn.backToRoadmaps")}
    </a>
  {:else}
    <a href={resolve("/account")} class={textLinkClasses}>
      {translation.t("signIn.noOrganisation.account")}
    </a>
  {/if}
{/if}
