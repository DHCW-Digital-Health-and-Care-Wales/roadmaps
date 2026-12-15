<script lang="ts" module>
  export interface AuthNoticeProps {
    class?: string | undefined
  }
</script>

<script lang="ts">
  import { useAuthNoticeValue } from "../use-auth-notice.svelte.ts"
  import AuthNoticeCallout from "./auth-notice-callout.svelte"

  /**
   * The outcome of connecting, disconnecting (signing out, in API mode) or staying
   * connected, at the top of the page in view, whichever page started it (no toasts: DHCW
   * has none). A failure, or another person's sign-in ending this tab's session, stays until
   * the next attempt, the session's end or a dismissal. A confirmation, of a disconnect or
   * of leaving an organisation (a connect shows itself, STY-056 D3), clears itself after a
   * short dwell, paused while it is hovered or holds focus.
   */
  const { class: className }: AuthNoticeProps = $props()

  const authNotice = useAuthNoticeValue()
</script>

{#if authNotice.notice}
  <!--
    A new state is a new notice: remounting announces a repeated failure again, and gives
    a confirmation a dwell of its own.
  -->
  {#key authNotice.version}
    <AuthNoticeCallout
      notice={authNotice.notice}
      onDismiss={authNotice.dismiss}
      class={className}
    />
  {/key}
{/if}
