<script lang="ts">
  import { useTranslation } from "@/i18n"

  import { useAuth } from "../use-auth.svelte.ts"

  /**
   * A live region naming the connection state, visible to no one: a Product Lead sees the
   * connection only when it needs action (STY-056 D3), but a screen reader is still told
   * when it changes. It never names the user: in Sheets mode a token proves access, not
   * identity (ADR-003), and in API mode the account menu names them.
   */
  const translation = useTranslation()
  const auth = useAuth()
</script>

<span role="status" class="sr-only">
  <!-- API mode's session has no Google in it (STY-109 D12). -->
  {translation.t(
    auth.mode === "api"
      ? `auth.api.status.${auth.state.status}`
      : `auth.status.${auth.state.status}`,
  )}
</span>
