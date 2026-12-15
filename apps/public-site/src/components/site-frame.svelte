<script lang="ts">
  import type { Snippet } from "svelte"
  import type { Attachment } from "svelte/attachments"
  import { useStrings } from "../i18n"
  import { roadmaps } from "../lib/roadmaps"
  import { isInfoPage } from "../lib/router"
  import { useSiteState } from "../lib/router.svelte"
  import { NO_ORG_FILTER } from "../lib/types"
  import BackToTop from "./back-to-top.svelte"
  import PhaseBanner from "./phase-banner.svelte"
  import SiteFooter from "./site-footer.svelte"
  import SiteHeader from "./site-header.svelte"

  /**
   * Layout chrome inside a `provideLanguage()` subtree: skip link, header, main
   * landmark with phase banner, footer and back-to-top link. Moves focus to the
   * new page's `<h1>` after client-side navigation between pages, and scrolls to
   * a hash fragment after post-mount view/filter hydration.
   */
  interface Props {
    children: Snippet
  }

  const { children }: Props = $props()
  const site = useSiteState()
  const strings = useStrings()

  const slug = $derived(site.route.slug)
  const infoPage = $derived(isInfoPage(slug) ? slug : null)
  const roadmap = $derived(
    slug && !infoPage ? roadmaps.find((r) => r.slug === slug) : undefined,
  )
  const isNotFound = $derived(slug !== null && !infoPage && !roadmap)
  const bilingualBanner = $derived(isNotFound && (!site.hasJs || slug === ""))
  // Only pages with the filter's controls show it in the header.
  const hasOrgFilter = $derived(
    slug === null ? roadmaps.length > 0 : Boolean(roadmap),
  )

  let previousSlug: string | null = site.route.slug

  // After client-side navigation, move focus to the new page's heading so
  // screen readers announce it.
  const focusHeadingOnNavigation: Attachment<HTMLElement> = (main) => {
    const currentSlug = slug
    if (previousSlug === currentSlug) return
    previousSlug = currentSlug
    main.querySelector("h1")?.focus()
  }

  // Prerendered HTML is always card view and unfiltered; once client mount
  // switches to `?view=list` or a filtered layout, re-jump to any hash target.
  let scrolledInitialHash = false
  $effect(() => {
    if (!site.hasJs || scrolledInitialHash) return
    scrolledInitialHash = true
    const { hash } = window.location
    if (hash.length <= 1) return
    const targetId = hash.slice(1)
    const frame = requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: "instant" })
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  })
</script>

<a href="#main-content" class="skip-link">
  {strings.site.skipLink}
</a>

<span id="top" tabindex="-1"></span>
<SiteHeader
  filter={hasOrgFilter ? site.filter : NO_ORG_FILTER}
  showSectionLinks={Boolean(roadmap)}
/>

<main id="main-content" {@attach focusHeadingOnNavigation}>
  <PhaseBanner bilingual={bilingualBanner} />
  {@render children()}
</main>

<SiteFooter dataSlug={roadmap?.slug} view={site.view} filter={site.filter} />
<BackToTop />
