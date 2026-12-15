<script lang="ts">
  import type { Component, Snippet } from "svelte"
  import { provideLanguage } from "../i18n"
  import type { Route } from "../lib/router"

  interface Props {
    serverRoute?: Route | undefined
    component?: Component<Record<string, unknown>> | undefined
    props?: Record<string, unknown> | undefined
    children?: Snippet | undefined
  }

  const { serverRoute, component: Target, props, children }: Props = $props()

  provideLanguage(() => serverRoute)
</script>

{#if Target}
  <Target {...props} />
{:else if children}
  {@render children()}
{/if}
