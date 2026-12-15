<script lang="ts" module>
  import type { ApiSession } from "@/domain/auth/api-session"

  export interface NoOrganisationPageProps {
    session: ApiSession
  }
</script>

<script lang="ts">
  import { resolve } from "$app/paths"
  import { textLinkClasses } from "@/components/layout/text-link-classes"
  import { Button } from "@/components/ui/button"
  import { useTranslation } from "@/i18n"

  import GateCard from "../components/gate-card.svelte"
  import { useRequestDisconnect } from "../disconnect-request.svelte.ts"

  /**
   * Signed in with no organisation (STY-109 D4): a calm card saying who is signed in, that
   * an admin's invitation is the way in, and the two things left to do.
   */
  const { session }: NoOrganisationPageProps = $props()

  const translation = useTranslation()
  const signOut = useRequestDisconnect()
  const titleId = $props.id()
</script>

<GateCard aria-labelledby={titleId}>
  <p class="text-body-xs text-muted-foreground">
    {translation.t("signIn.noOrganisation.signedInAs", {
      name: session.displayName,
    })}
  </p>
  <h1 id={titleId} class="text-heading-l text-pretty">
    {translation.t("signIn.noOrganisation.title")}
  </h1>
  <p class="text-pretty">
    {translation.t("signIn.noOrganisation.description")}
  </p>
  <p>
    <a href={resolve("/account")} class={textLinkClasses}>
      {translation.t("signIn.noOrganisation.account")}
    </a>
  </p>
  <Button variant="secondary" class="w-full" onclick={signOut}>
    {translation.t("auth.api.signOut")}
  </Button>
</GateCard>
