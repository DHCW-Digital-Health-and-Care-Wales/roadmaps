<script lang="ts">
  import { getAppRuntime } from "@/app/runtime"
  import InvitationAcceptPage from "@/features/auth/pages/invitation-accept-page.svelte"

  const tokens = getAppRuntime().invitationToken
</script>

<InvitationAcceptPage {tokens} />
