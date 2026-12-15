<script lang="ts" module>
  /**
   * The cards an invitation ends on when it can't be previewed or accepted (STY-112 Design
   * 2B, D6, D10, D11), on its own page and on sign-in after the API's callback. None names
   * the invited address, the token or a code.
   */
  export type InvitationCardsProps =
    | {
        /** `2S1`: the link is no valid pending invitation's, or its provider isn't enabled. */
        readonly kind: "unavailable"
      }
    | {
        /**
         * `2S2`: the callback found another verified email. The token is gone from the tab,
         * so the way to accept is the original link again; no sign-in is offered (STY-112 D6).
         */
        readonly kind: "email-mismatch"
      }
    | {
        /**
         * The page has no token to show (a refresh, a direct visit, a Back from the
         * provider), or a redeeming sign-in didn't finish (STY-112 D10, D11).
         */
        readonly kind: "reopen"
      }
    | {
        /** `2S3`: the invitation, or the providers beside it, couldn't be read; the token stays. */
        readonly kind: "lookup-failed"
        /** Try again was pressed and the API hasn't answered yet. */
        readonly retrying: boolean
        /** Asks again for the invitation and the providers. */
        readonly onRetry: () => void
      }
</script>

<script lang="ts">
  import {
    CircleAlert,
    LoaderCircle,
    MailX,
    UserX,
    type LucideIcon,
  } from "@lucide/svelte"
  import type { Snippet } from "svelte"

  import { resolve } from "$app/paths"
  import InsetText from "@/components/layout/inset-text.svelte"
  import { textLinkClasses } from "@/components/layout/text-link-classes"
  import { Button } from "@/components/ui/button"
  import { apiSessionOf } from "@/domain/auth/auth-client"
  import { useTranslation } from "@/i18n"

  import { useAuth } from "../use-auth.svelte.ts"
  import BackToRoadmaps from "./back-to-roadmaps.svelte"
  import GateCard from "./gate-card.svelte"

  const props: InvitationCardsProps = $props()

  const translation = useTranslation()
  const auth = useAuth()
  const signedIn = $derived(apiSessionOf(auth.state) !== null)
  const id = $props.id()
  const titleId = `${id}-title`
  const stepsId = `${id}-steps`
</script>

{#snippet wayOut(toSignIn = true)}
  {#if signedIn}
    <p>
      <BackToRoadmaps />
    </p>
  {:else if toSignIn}
    <p>
      <a href={resolve("/(gate)/sign-in")} class={textLinkClasses}>
        {translation.t("signIn.backToSignIn")}
      </a>
    </p>
  {/if}
{/snippet}

{#snippet card(title: string, Icon: LucideIcon | undefined, body: Snippet)}
  <GateCard aria-labelledby={titleId}>
    <h1 id={titleId} class="flex items-start gap-2 text-heading-l text-pretty">
      {#if Icon}
        <Icon aria-hidden="true" class="mt-1 size-6 shrink-0" />
      {/if}
      {title}
    </h1>
    {@render body()}
  </GateCard>
{/snippet}

{#if props.kind === "unavailable"}
  {#snippet body()}
    <p class="text-pretty">
      {translation.t("invitation.unavailable.description")}
    </p>
    {@render wayOut(true)}
  {/snippet}
  {@render card(translation.t("invitation.unavailable.title"), MailX, body)}
{:else if props.kind === "email-mismatch"}
  {#snippet body()}
    <InsetText tone="info" class="flex flex-col gap-2 py-3 text-body-xs">
      <p id={stepsId} class="font-bold">
        {translation.t("invitation.emailMismatch.stepsTitle")}
      </p>
      <ol aria-labelledby={stepsId} class="list-decimal pl-5">
        <li>{translation.t("invitation.emailMismatch.openLink")}</li>
        <li>{translation.t("invitation.emailMismatch.signInInvited")}</li>
      </ol>
    </InsetText>
    {@render wayOut(false)}
  {/snippet}
  {@render card(translation.t("invitation.emailMismatch.title"), UserX, body)}
{:else if props.kind === "reopen"}
  {#snippet body()}
    <p class="text-pretty">{translation.t("invitation.reopen.description")}</p>
    {@render wayOut(true)}
  {/snippet}
  {@render card(translation.t("invitation.reopen.title"), undefined, body)}
{:else}
  {@const lookupFailed = props}
  {#snippet body()}
    <p class="text-pretty">
      {translation.t("invitation.lookupFailed.description")}
    </p>
    <Button
      class="w-full"
      disabled={lookupFailed.retrying}
      focusableWhenDisabled
      aria-busy={lookupFailed.retrying}
      onclick={lookupFailed.onRetry}
    >
      {#if lookupFailed.retrying}
        <LoaderCircle
          data-icon="inline-start"
          aria-hidden="true"
          class="animate-spin"
        />
      {/if}
      {translation.t("common.tryAgain")}
    </Button>
    {@render wayOut(true)}
  {/snippet}
  {@render card(
    translation.t("invitation.lookupFailed.title"),
    CircleAlert,
    body,
  )}
{/if}
