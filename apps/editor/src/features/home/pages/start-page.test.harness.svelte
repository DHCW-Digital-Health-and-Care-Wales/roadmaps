<script lang="ts">
  import AuthNotice from "@/features/auth/components/auth-notice.svelte"
  import {
    setAuthNoticeContext,
    useAuthNotice,
  } from "@/features/auth/use-auth-notice.svelte.ts"

  import HomePage from "./home-page.svelte"

  setAuthNoticeContext(useAuthNotice())
</script>

<main>
  <AuthNotice />
  <HomePage />
</main>
