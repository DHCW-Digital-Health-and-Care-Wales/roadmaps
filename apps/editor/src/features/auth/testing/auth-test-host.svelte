<script lang="ts">
  import type { i18n } from "i18next"
  import { type Component, untrack } from "svelte"

  import type { AuthClient } from "@/domain/auth/auth-client"
  import { createI18n, setI18nContext, type Language } from "@/i18n"

  import { provideAuth } from "../auth-context.svelte.ts"
  import AuthRunner from "./auth-runner.svelte"

  interface Props {
    client?: AuthClient | undefined
    language?: Language | undefined
    i18n?: i18n | undefined
    run?: (() => void) | undefined
    component?: Component<never> | undefined
    componentProps?: Record<string, unknown> | undefined
  }

  const {
    client,
    language,
    i18n: providedI18n,
    run,
    component: Target,
    componentProps = {},
  }: Props = $props()

  const RenderedTarget = $derived(
    Target as unknown as Component<Record<string, unknown>> | undefined,
  )

  setI18nContext(untrack(() => providedI18n ?? createI18n({ language })))
  const initialClient = untrack(() => client)
  if (initialClient) provideAuth(initialClient)
</script>

{#if run}
  <AuthRunner {run} />
{/if}
{#if RenderedTarget}
  <RenderedTarget {...componentProps} />
{/if}
