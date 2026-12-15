<script lang="ts">
  import { MAIN_ID } from "@/components/layout/main-landmark"
  import { useRequestDisconnect } from "@/features/auth/disconnect-request.svelte.ts"

  import DisconnectQuestion from "./disconnect-question.svelte"

  const requestDisconnect = useRequestDisconnect()
</script>

<button type="button" onclick={requestDisconnect}>Request disconnect</button>
<main id={MAIN_ID} tabindex="-1">Page body</main>
<DisconnectQuestion />
