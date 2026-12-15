import { onDestroy } from "svelte"
import { SvelteSet, SvelteURL } from "svelte/reactivity"

const BASE = "/product-roadmaps"
const DEFAULT_URL = `http://localhost${BASE}/en/`

interface GotoOptions {
  replace?: boolean
  shallow?: boolean
  reset?: boolean
}

interface MockNavigation {
  readonly type: "goto" | "popstate"
  readonly from: { readonly url: URL } | null
  readonly to: { readonly url: URL } | null
}

// `$app/env`
export const browser = typeof window !== "undefined"
export const dev = false
export const building = false

// `$app/paths`
export const asset = (file: string) => `${BASE}/${file.replace(/^\/+/, "")}`
export const resolve = (route: string, params?: Record<string, string>) =>
  `${BASE}${
    route.startsWith("/")
      ? route.replace(
          /\[([^\]=]+)(?:=[^\]]+)?\]/g,
          (_m, name: string) => params?.[name] ?? "",
        )
      : `/${route}`
  }`

// `$app/state`
export const page = $state<{ url: URL; shallow: { url: URL } | null }>({
  url: new SvelteURL(DEFAULT_URL),
  shallow: null,
})

// `$app/navigation`
export const gotoCalls: {
  readonly url: string
  readonly options: GotoOptions | undefined
}[] = []

const hooks = {
  before: new SvelteSet<(nav: MockNavigation & { cancel(): void }) => void>(),
  on: new SvelteSet<(nav: MockNavigation) => void>(),
  after: new SvelteSet<(nav: MockNavigation) => void>(),
}

const makeHook =
  <T>(set: SvelteSet<T>) =>
  (callback: T): void => {
    set.add(callback)
    const remove = () => {
      set.delete(callback)
    }
    try {
      onDestroy(remove)
    } catch {
      try {
        $effect(() => remove)
      } catch {
        // Outside component or effect; cleared by `resetKitMocks()`.
      }
    }
  }

export const beforeNavigate = makeHook(hooks.before)
export const onNavigate = makeHook(hooks.on)
export const afterNavigate = makeHook(hooks.after)

const toUrl = (url: string | URL, base: string | URL) =>
  url instanceof URL ? new SvelteURL(url.href) : new SvelteURL(url, base)

function applyUrl(
  nextUrl: SvelteURL,
  shallow = false,
  history?: "push" | "replace",
): void {
  page.url = nextUrl
  page.shallow = shallow ? { url: nextUrl } : null
  if (!history || typeof window === "undefined") return
  const relative = `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`
  if (history === "replace") window.history.replaceState(null, "", relative)
  else window.history.pushState(null, "", relative)
}

export function goto(url: string | URL, opts?: GotoOptions): Promise<void> {
  const nextUrl = toUrl(url, page.url)
  const nav: MockNavigation = {
    type: "goto",
    from: { url: new SvelteURL(page.url.href) },
    to: { url: nextUrl },
  }
  const guard = { cancelled: false }
  const cancel = () => {
    guard.cancelled = true
  }
  for (const cb of [...hooks.before]) cb({ ...nav, cancel })
  if (guard.cancelled) return Promise.resolve()

  for (const cb of [...hooks.on]) cb(nav)
  gotoCalls.push({
    url: typeof url === "string" ? url : url.href,
    options: opts,
  })
  applyUrl(nextUrl, opts?.shallow ?? false, opts?.replace ? "replace" : "push")
  for (const cb of [...hooks.after]) cb(nav)
  return Promise.resolve()
}

/** Sets `page.url`, clears shallow state, and syncs `window.location` in jsdom. */
export const setTestUrl = (url: string | URL): void => {
  applyUrl(toUrl(url, "http://localhost"), false, "replace")
}

export function resetKitMocks(initialUrl = DEFAULT_URL): void {
  setTestUrl(initialUrl)
  gotoCalls.length = 0
  for (const set of Object.values(hooks)) set.clear()
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    const from = { url: new SvelteURL(page.url.href) }
    const nextUrl = new SvelteURL(window.location.href)
    applyUrl(nextUrl)
    const nav: MockNavigation = { type: "popstate", from, to: { url: nextUrl } }
    for (const cb of [...hooks.after]) cb(nav)
  })
}
