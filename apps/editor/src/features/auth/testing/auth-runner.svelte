<script lang="ts">
  import { untrack } from "svelte"

  interface Props {
    run: () => void
  }

  const { run }: Props = $props()
  untrack(() => run)()
</script>
