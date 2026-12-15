<script lang="ts">
  import { useSessionAction } from "../session-action.svelte.ts"

  interface Props {
    onAction: (count: number) => void
  }

  const { onAction }: Props = $props()

  let count = $state(0)
  // Carries on with the count as rendered then, not as it was when pressed.
  const run = useSessionAction(() => {
    onAction(count)
  })
</script>

<button
  type="button"
  onclick={(event) => {
    run(event.currentTarget)
  }}
>
  Publish changes
</button>
<button
  type="button"
  onclick={() => {
    count += 1
  }}
>
  Count
</button>
