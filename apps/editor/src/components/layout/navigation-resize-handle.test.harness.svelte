<script lang="ts">
  import { untrack } from "svelte"

  import NavigationResizeHandle from "./navigation-resize-handle.svelte"

  interface Props {
    start?: number | undefined
    onResizeEnd: (width: number) => void
  }

  const { start = 256, onResizeEnd }: Props = $props()
  let width = $state(untrack(() => start))
</script>

<NavigationResizeHandle
  {width}
  onResize={(next: number) => {
    width = next
  }}
  {onResizeEnd}
/>
<output>{width}</output>
