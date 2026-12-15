<script lang="ts">
  import type { Component } from "svelte"

  import AppProviders from "@/app/providers.svelte"
  import RootLayout from "@/app/root-layout.svelte"
  import type { AppRuntime } from "@/app/runtime"
  import TenantLayout from "@/routes/[tenantSlug]/+layout.svelte"

  interface Props {
    runtime: AppRuntime
    /** The page component mounted inside the real root (and optional tenant) layout. */
    component: Component<Record<string, unknown>>
    /** Props forwarded directly to `component`. */
    componentProps?: Record<string, unknown> | undefined
    /** When true, wraps `component` in `src/routes/[tenantSlug]/+layout.svelte`. */
    inTenantLayout?: boolean | undefined
  }

  const {
    runtime,
    component: PageComponent,
    componentProps = {},
    inTenantLayout = false,
  }: Props = $props()
</script>

<AppProviders services={runtime.services}>
  <RootLayout {runtime}>
    {#if inTenantLayout}
      <TenantLayout>
        <PageComponent {...componentProps} />
      </TenantLayout>
    {:else}
      <PageComponent {...componentProps} />
    {/if}
  </RootLayout>
</AppProviders>
