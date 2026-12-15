<script lang="ts">
  import SiteFrame from "../components/site-frame.svelte"
  import { provideLanguage } from "../i18n"
  import type { Route } from "../lib/router"
  import TestAppBody from "./test-app-body.svelte"

  interface Props {
    serverRoute?: Route | undefined
    siteUrl?: string | undefined
    isRoot?: boolean
  }

  const { serverRoute, siteUrl, isRoot = false }: Props = $props()

  provideLanguage(() => serverRoute)
</script>

<SiteFrame>
  <TestAppBody {siteUrl} {isRoot} />
</SiteFrame>
