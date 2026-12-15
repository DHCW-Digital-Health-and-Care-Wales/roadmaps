<script lang="ts">
  import {
    useScrollableRegionFocus,
    type ScrollableRegionProps,
  } from "./use-scrollable-region-focus.svelte"

  const {
    element,
    onRead,
  }: {
    element: HTMLElement | null
    onRead: (region: ScrollableRegionProps | undefined) => void
  } = $props()

  const region = useScrollableRegionFocus()

  $effect.pre(() => {
    if (!element) return
    return region.attach(element)
  })

  $effect(() => {
    onRead(region.current)
  })
</script>
