<script lang="ts" module>
  import type { InvitationTokenStore } from "../invitation-token"

  export interface HeldInvitationProps {
    seq: number
    tokens: InvitationTokenStore
  }
</script>

<script lang="ts">
  import { untrack } from "svelte"

  import { useTranslation } from "@/i18n"
  import { isAppError } from "@/lib/errors"

  import InvitationCards from "../components/invitation-cards.svelte"
  import { useInvitationLookup } from "../invitation-lookup.svelte.ts"
  import { useApiAuth, useSignInProviders } from "../use-api-auth.svelte.ts"
  import InvitationPreviewCard from "./invitation-preview-card.svelte"
  import Waiting from "./waiting.svelte"

  /**
   * Looks the held token up, beside the providers the API enables (STY-112 D11, D15): its
   * key is the store's sequence, never the token, which only the query's function reads,
   * and nothing is kept once the page lets go of it.
   */
  const { seq, tokens }: HeldInvitationProps = $props()

  const translation = useTranslation()
  const apiAuth = useApiAuth()
  const providers = useSignInProviders()
  const lookup = useInvitationLookup(
    () => seq,
    untrack(() => tokens),
  )

  /** Try again was pressed: its card stays, busy, until both answer. */
  let retrying = $state(false)

  function retry(): void {
    retrying = true
    void lookup.refetch()
    void apiAuth.refreshProviders()
  }

  const answering = $derived(
    lookup.isFetching || providers.current.status === "loading",
  )
  const enabledProvider = $derived.by(() => {
    if (providers.current.status !== "loaded" || !lookup.data) return undefined
    const target = lookup.data.provider
    return providers.current.providers.find(({ id }) => id === target)
  })
  const view = $derived.by(() => {
    if (lookup.isError) {
      return isAppError(lookup.error) && lookup.error.kind === "not-found"
        ? ("unavailable" as const)
        : ("lookup-failed" as const)
    }
    if (providers.current.status === "unavailable" || (retrying && answering)) {
      return "lookup-failed" as const
    }
    if (lookup.isPending || providers.current.status === "loading") {
      return "checking" as const
    }
    return enabledProvider ? ("preview" as const) : ("unavailable" as const)
  })
</script>

{#if view === "unavailable"}
  <InvitationCards kind="unavailable" />
{:else if view === "lookup-failed"}
  <InvitationCards kind="lookup-failed" retrying={answering} onRetry={retry} />
{:else if view === "checking"}
  <Waiting label={translation.t("invitation.checking")} />
{:else if enabledProvider && lookup.data}
  <InvitationPreviewCard
    invitation={lookup.data}
    provider={enabledProvider.id}
    {tokens}
  />
{/if}
