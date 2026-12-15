<script lang="ts">
  import { untrack } from "svelte"

  import { provideEditSurface } from "@/components/edit-surface/edit-surface-context.svelte.ts"
  import { provideTheme } from "@/components/theme/theme-context.svelte.ts"
  import type { AuthClient } from "@/domain/auth/auth-client"
  import { createI18n, setI18nContext, type Language } from "@/i18n"

  import { provideAuth } from "../auth-context.svelte.ts"
  import AccountMenu from "./account-menu.svelte"

  interface Props {
    client: AuthClient
    language?: Language | undefined
  }

  const { client, language }: Props = $props()

  setI18nContext(untrack(() => createI18n({ language })))
  provideAuth(untrack(() => client))
  provideTheme()
  provideEditSurface()
</script>

<AccountMenu />
