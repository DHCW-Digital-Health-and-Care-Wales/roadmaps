<script lang="ts">
  import { QueryClientProvider } from "@tanstack/svelte-query"
  import type { Snippet } from "svelte"

  import AppContext from "./app-context.svelte"
  import type { AppServices } from "./composition"

  interface Props {
    services: AppServices
    children: Snippet
  }

  /**
   * Mounts TanStack Query's `QueryClientProvider`, then wires every app-wide context flatly
   * inside `AppContext` (which reads `useQueryClient()`).
   */
  const { services, children }: Props = $props()
</script>

<QueryClientProvider client={services.queryClient}>
  <AppContext {services}>
    {@render children()}
  </AppContext>
</QueryClientProvider>
