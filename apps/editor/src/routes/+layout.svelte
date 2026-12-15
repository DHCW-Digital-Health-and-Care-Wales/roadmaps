<script lang="ts">
  import "@/styles/globals.css"

  import type { Snippet } from "svelte"

  import AppProviders from "@/app/providers.svelte"
  import RootLayout from "@/app/root-layout.svelte"
  import { getAppRuntime } from "@/app/runtime"

  interface Props {
    children: Snippet
  }

  const { children }: Props = $props()
  const runtime = getAppRuntime()
</script>

<AppProviders services={runtime.services}>
  <RootLayout {runtime}>
    {@render children()}
  </RootLayout>
</AppProviders>
