<script lang="ts">
  // Self-hosted variable Roboto (DHCW digital interface font), every subset (Welsh ŵ and
  // ŷ are in latin-ext), each fetched only when a page uses it. Bundled into the build so
  // no third-party font service is called.
  import "@fontsource-variable/roboto"
  import "../index.css"
  import type { Snippet } from "svelte"
  import { page } from "$app/state"
  import SiteFrame from "../components/site-frame.svelte"
  import { defaultLanguage, provideLanguage } from "../i18n"
  import { routeFromPath, type Route } from "../lib/router"

  interface Props {
    children: Snippet
  }

  const { children }: Props = $props()

  // Prerendering `/404` builds `dist/404.html` with a generic empty slug so the
  // language toggle links to `/cy/` and `/en/`. When served on GitHub Pages at a
  // missing path like `/en/nope/`, `page.url.pathname` carries the real route.
  const serverRoute = $derived.by<Route | undefined>(() => {
    const parsed = routeFromPath(page.url.pathname)
    if (
      parsed.lang === null &&
      (parsed.slug === "404" || parsed.slug === "404.html")
    ) {
      return { lang: defaultLanguage, slug: "" }
    }
    return undefined
  })

  provideLanguage(() => serverRoute)
</script>

<SiteFrame>
  {@render children()}
</SiteFrame>
