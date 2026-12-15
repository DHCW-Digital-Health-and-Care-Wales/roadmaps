<script lang="ts">
  import SignInPage from "@/features/auth/pages/sign-in-page.svelte"

  import type { PageProps } from "./$types"

  const { data }: PageProps = $props()
</script>

<SignInPage search={data.search} />
