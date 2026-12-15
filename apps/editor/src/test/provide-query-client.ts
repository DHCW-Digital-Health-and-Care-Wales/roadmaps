import { setQueryClientContext, type QueryClient } from "@tanstack/svelte-query"
import { onDestroy, onMount } from "svelte"

/**
 * Provides a `QueryClient` on Svelte context and mounts/unmounts it with the host
 * component's lifecycle, mirroring `QueryClientProvider` without a wrapper element (test code only).
 */
export function provideQueryClient(client: QueryClient): void {
  setQueryClientContext(client)
  onMount(() => {
    client.mount()
  })
  onDestroy(() => {
    client.unmount()
  })
}
