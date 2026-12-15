<script lang="ts">
  import NotFoundState from "../components/not-found-state.svelte"
  import PageHead from "../components/page-head.svelte"
  import { defaultLanguage, useLanguage } from "../i18n"
  import { organisationsWithWork } from "../lib/roadmap-helpers"
  import { roadmaps } from "../lib/roadmaps"
  import { isInfoPage, pathFor } from "../lib/router"
  import { useSiteState } from "../lib/router.svelte"
  import {
    infoPageMeta,
    landingPageMeta,
    notFoundPageMeta,
    roadmapPageMeta,
  } from "../lib/site-meta"
  import InfoPage from "../pages/info-page.svelte"
  import LandingPage from "../pages/landing-page.svelte"
  import RoadmapPage from "../pages/roadmap-page.svelte"

  interface Props {
    siteUrl?: string | undefined
    isRoot?: boolean
  }

  const { siteUrl, isRoot = false }: Props = $props()
  const language = useLanguage()
  const site = useSiteState()
  const organisations = organisationsWithWork(roadmaps)

  const slug = $derived(site.route.slug)
  const infoPage = $derived(isInfoPage(slug) ? slug : null)
  const roadmap = $derived(
    slug && !infoPage ? roadmaps.find((r) => r.slug === slug) : undefined,
  )
  const notFoundSlug = $derived(site.hasJs && slug ? slug : "")

  const meta = $derived.by(() => {
    if (slug === null) return landingPageMeta(language.lang, siteUrl)
    if (infoPage) return infoPageMeta(language.lang, infoPage, siteUrl)
    if (roadmap) return roadmapPageMeta(language.lang, roadmap, siteUrl)
    return notFoundPageMeta(language.lang, notFoundSlug, siteUrl)
  })
</script>

<PageHead
  {meta}
  noscriptRedirect={isRoot ? pathFor(defaultLanguage, null) : undefined}
/>

{#if slug === null}
  <LandingPage {roadmaps} filter={site.filter} />
{:else if infoPage}
  <InfoPage page={infoPage} />
{:else if roadmap}
  <RoadmapPage
    {roadmap}
    view={site.view}
    filter={site.filter}
    {organisations}
  />
{:else}
  <NotFoundState slug={notFoundSlug} />
{/if}
