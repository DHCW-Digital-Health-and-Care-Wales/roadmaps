<script lang="ts">
  import { heldApiSessionOf } from "@/domain/auth/auth-client"
  import { useAuth } from "@/features/auth/use-auth.svelte.ts"
  import { useWorkspaceTenant } from "@/features/roadmaps/navigation/workspace-links.svelte.ts"

  import MemberDirectory from "./member-directory.svelte"

  /**
   * `/[tenantSlug]/members` (STY-178), in API mode: who is in the tenant, with their roles
   * and the roadmaps they lead (STY-182), and, to a member who may manage members, their
   * emails, last sign-in and any disabled account (ADR-019 Option 9). Handles loading,
   * failure and an expired session, as the families page does, with Refresh once
   * something has been read, which reads the members, assignments and roadmaps again.
   */
  const tenant = useWorkspaceTenant()
  const auth = useAuth()
  const session = $derived(heldApiSessionOf(auth.state))
</script>

{#if tenant.current}
  <!-- Start a fresh panel for every tenant and person, retaining it through expiry. -->
  {#key JSON.stringify([tenant.current.tenantSlug, session?.personId])}
    <MemberDirectory tenant={tenant.current} />
  {/key}
{/if}
