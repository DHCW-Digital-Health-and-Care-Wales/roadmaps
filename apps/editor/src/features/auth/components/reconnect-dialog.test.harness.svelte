<script lang="ts">
  import { untrack } from "svelte"

  import type { AuthClient } from "@/domain/auth/auth-client"
  import { createI18n, setI18nContext, type Language } from "@/i18n"

  import { provideAuth } from "../auth-context.svelte.ts"
  import { provideReconnectDialog } from "../reconnect-dialog-context.svelte.ts"
  import ReconnectDialogActionProbe from "./reconnect-dialog-action-probe.test.harness.svelte"
  import ReconnectDialogHost from "./reconnect-dialog-host.svelte"

  interface Props {
    client: AuthClient
    language?: Language | undefined
    shown?: boolean | undefined
    onAction: (count: number) => void
  }

  const { client, language, shown = true, onAction }: Props = $props()

  setI18nContext(untrack(() => createI18n({ language })))
  provideAuth(untrack(() => client))
  const reconnect = provideReconnectDialog()
</script>

{#if shown}
  <ReconnectDialogActionProbe {onAction} />
{/if}
<ReconnectDialogHost {reconnect} />
