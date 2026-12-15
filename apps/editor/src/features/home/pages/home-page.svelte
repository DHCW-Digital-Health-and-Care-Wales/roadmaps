<script lang="ts">
  import { untrack } from "svelte"

  import { heldApiSessionOf, type AuthState } from "@/domain/auth/auth-client"
  import LoadingPage from "@/features/auth/pages/loading-page.svelte"
  import NoOrganisationPage from "@/features/auth/pages/no-organisation-page.svelte"
  import { useAuth } from "@/features/auth/use-auth.svelte.ts"
  import RoadmapsPage from "@/features/roadmaps/pages/roadmaps-page.svelte"

  import StartPage from "./start-page.svelte"

  /** Connected, or expired: the roadmaps stay put with a Reconnect prompt. */
  function hasSession(status: AuthState["status"]): boolean {
    return status === "connected" || status === "expired"
  }

  /**
   * `/`: in Sheets mode, the roadmaps while there is a session (live or expired), otherwise
   * the start page with Connect. While connecting, it keeps whichever view started the
   * attempt, so reconnecting from the roadmaps does not flash the start page. In API mode
   * the route sends everyone else on, so it is "No organisation access" (STY-109 D12).
   */
  const auth = useAuth()
  const session = $derived(heldApiSessionOf(auth.state))

  // Keeps the last settled choice while Sheets is `connecting`, avoiding a flash.
  let settledShowRoadmaps = $state(untrack(() => hasSession(auth.state.status)))
  $effect.pre(() => {
    const status = auth.state.status
    if (status !== "connecting") {
      settledShowRoadmaps = hasSession(status)
    }
  })

  const showRoadmaps = $derived(
    auth.state.status === "connecting"
      ? settledShowRoadmaps
      : hasSession(auth.state.status),
  )
</script>

{#if auth.mode === "api"}
  {#if session}
    <NoOrganisationPage {session} />
  {:else}
    <LoadingPage />
  {/if}
{:else if showRoadmaps}
  <RoadmapsPage />
{:else}
  <StartPage />
{/if}
