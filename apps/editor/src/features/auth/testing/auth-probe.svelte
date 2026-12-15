<script lang="ts">
  import { useAuth } from "../use-auth.svelte.ts"

  interface Props {
    connectLabel: string
    disconnectLabel: string
  }

  const { connectLabel, disconnectLabel }: Props = $props()
  const auth = useAuth()
</script>

<output>{auth.state.status}</output>
<button type="button" onclick={auth.connect}>{connectLabel}</button>
<button type="button" onclick={auth.disconnect}>{disconnectLabel}</button>
