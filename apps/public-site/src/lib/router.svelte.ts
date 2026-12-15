import { createContext, onMount } from "svelte"
import { browser } from "$app/env"
import { goto } from "$app/navigation"
import { resolve } from "$app/paths"
import { page } from "$app/state"
import type { ResolvedPathname } from "$app/types"
import type { Language } from "../i18n/languages"
import {
  orgFilterFromSearch,
  relativeDataPathFor,
  relativePathFor,
  routeFromPath,
  sameOrgFilter,
  stripBase,
  viewFromSearch,
  withOrgFilter,
  type Route,
  type View,
} from "./router"
import { NO_ORG_FILTER, type OrgFilter } from "./types"

/**
 * Reactive URL and progressive-enhancement state shared across the public site.
 *
 * `hasJs` starts `false` during SSR/prerender and initial hydration so static
 * HTML never reads `page.url.search` (which SvelteKit forbids during prerender)
 * and initial client hydration matches the prerendered DOM without mismatch.
 */
export interface SiteState {
  /** False during SSR/prerender and initial hydration; true after mount. */
  readonly hasJs: boolean
  /** Current route derived from `page.url.pathname` (or an explicit override). */
  readonly route: Route
  /** Current layout view (`"cards"` while `!hasJs`, else from `?view=list`). */
  readonly view: View
  /** Current organisation filter (`NO_ORG_FILTER` while `!hasJs`, else from `?org=`). */
  readonly filter: OrgFilter
}

export interface NavigateOptions {
  replace?: boolean
  reset?: boolean
  shallow?: boolean
}

const [getSiteState, setSiteStateInternal, hasSiteState] =
  createContext<SiteState>()

/**
 * SvelteKit 3 shallow `goto` updates `page.shallow.url` rather than `page.url`,
 * so reading `page.shallow?.url ?? page.url` reflects both full and shallow
 * navigations as well as Back/Forward to shallow-replaced entries.
 */
function currentUrl() {
  return page.shallow?.url ?? page.url
}

// Browser-only optimistic filter state: `goto()` is async, while `keepInPlace()`
// uses `flushSync()` to measure the post-filter layout synchronously before
// adjusting scroll position and moving focus. Never written during SSR.
let pendingToken = 0
let pendingOrgFilter = $state.raw<{
  readonly token: number
  readonly filter: OrgFilter
} | null>(null)

/**
 * Creates a reactive `SiteState` bound to SvelteKit's `$app/state` `page`.
 * Must be called during component initialisation.
 */
function createSiteState(
  getOverrideRoute?: () => Route | undefined,
): SiteState {
  let mounted = $state(false)
  onMount(() => {
    mounted = true
  })

  let cachedFilter: OrgFilter = NO_ORG_FILTER
  function stableOrgFilter(next: OrgFilter): OrgFilter {
    if (!sameOrgFilter(cachedFilter, next)) {
      cachedFilter = next
    }
    return cachedFilter
  }

  const route = $derived(
    getOverrideRoute?.() ?? routeFromPath(currentUrl().pathname),
  )
  const view = $derived<View>(
    mounted ? viewFromSearch(currentUrl().search) : "cards",
  )
  const filter = $derived<OrgFilter>(
    mounted
      ? stableOrgFilter(
          pendingOrgFilter?.filter ?? orgFilterFromSearch(currentUrl().search),
        )
      : NO_ORG_FILTER,
  )

  return {
    get hasJs() {
      return mounted
    },
    get route() {
      return route
    },
    get view() {
      return view
    },
    get filter() {
      return filter
    },
  }
}

/** Creates and provides `SiteState` in Svelte context for the current subtree. */
export function provideSiteState(
  getOverrideRoute?: () => Route | undefined,
): SiteState {
  const state = createSiteState(getOverrideRoute)
  return setSiteStateInternal(state)
}

/** Reads `SiteState` from context, falling back to a local instance if rendered standalone. */
export function useSiteState(): SiteState {
  return hasSiteState() ? getSiteState() : createSiteState()
}

/**
 * Sets the organisation filter in the URL via SvelteKit 3 shallow routing
 * (`replace: true, reset: false, shallow: true`) so Back leaves the page
 * instead of stepping through every filter change, while updating the reactive
 * filter synchronously for `keepInPlace()` (`flushSync`).
 */
export function setOrgFilter(filter: OrgFilter): Promise<void> {
  if (!browser) return Promise.resolve()
  const current = currentUrl()
  const relative = stripBase(current.pathname)
  if (relative === null) return Promise.resolve()

  const currentRelative = `${relative}${current.search}${current.hash}`
  const nextRelative = withOrgFilter(currentRelative, filter)
  if (nextRelative === currentRelative) return Promise.resolve()

  const token = ++pendingToken
  pendingOrgFilter = { token, filter }

  const target = resolveHref(nextRelative)
  return goto(target, {
    replace: true,
    reset: false,
    shallow: true,
  }).finally(() => {
    if (pendingOrgFilter?.token === token) {
      pendingOrgFilter = null
    }
  })
}

/**
 * Navigates to an app-relative href via SvelteKit 3 `goto(resolve(...))`,
 * skipping a redundant history entry when already at that exact URL.
 */
export function navigateTo(
  relativeHref: string,
  options: NavigateOptions = {},
): Promise<void> {
  if (!browser) return Promise.resolve()
  const current = currentUrl()
  const relative = stripBase(current.pathname)
  if (
    relative !== null &&
    relativeHref === `${relative}${current.search}${current.hash}`
  ) {
    return Promise.resolve()
  }
  const target = resolveHref(relativeHref)
  return goto(target, options)
}

/** Resolves a language-scoped page link via `$app/paths`, optionally preserving an org filter. */
export function resolvePath(
  lang: Language,
  slug: string | null,
  filter?: OrgFilter,
): ResolvedPathname {
  const relative = relativePathFor(lang, slug)
  const href = filter ? withOrgFilter(relative, filter) : relative
  return resolveHref(href)
}

/** Resolves a roadmap's published JSON link via `$app/paths`. */
export function resolveDataPath(slug: string): ResolvedPathname {
  return resolveHref(relativeDataPathFor(slug))
}

/** Resolves a roadmap page link with a layout view and organisation filter via `$app/paths`. */
export function resolveViewPath(
  lang: Language,
  slug: string,
  view: View,
  filter: OrgFilter,
): ResolvedPathname {
  const base = `${relativePathFor(lang, slug)}${view === "list" ? "?view=list" : ""}`
  return resolveHref(withOrgFilter(base, filter))
}

/** Resolves an arbitrary app-relative href (path, query and/or hash) via `$app/paths`. */
export function resolveHref(relativeHref: string): ResolvedPathname {
  return resolve(relativeHref.replace(/^\/+/, ""))
}

/** Clears optimistic filter state between tests. */
export function resetRouterState(): void {
  pendingToken = 0
  pendingOrgFilter = null
}
