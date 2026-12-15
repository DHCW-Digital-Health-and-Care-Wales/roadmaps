import { SvelteURL } from "svelte/reactivity"

const BASE = "/product-roadmaps"
const DEFAULT_URL = `http://localhost${BASE}/en/`

interface GotoOptions {
  replace?: boolean
  shallow?: boolean
  reset?: boolean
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

const toUrl = (url: string | URL, base: string | URL) =>
  url instanceof URL ? new SvelteURL(url.href) : new SvelteURL(url, base)

function applyUrl(
  nextUrl: SvelteURL,
  shallow = false,
  history?: "push" | "replace",
): void {
  if (shallow) {
    page.shallow = { url: nextUrl }
  } else {
    page.url = nextUrl
    page.shallow = null
  }
  if (!history || typeof window === "undefined") return
  const relative = `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`
  if (history === "replace") window.history.replaceState(null, "", relative)
  else window.history.pushState(null, "", relative)
}

export function goto(url: string | URL, opts?: GotoOptions): Promise<void> {
  const nextUrl = toUrl(url, page.shallow?.url ?? page.url)
  gotoCalls.push({
    url: typeof url === "string" ? url : url.href,
    options: opts,
  })
  applyUrl(nextUrl, opts?.shallow ?? false, opts?.replace ? "replace" : "push")
  return Promise.resolve()
}

/** Sets `page.url`, clears shallow state, and syncs `window.location` in jsdom. */
export const setTestUrl = (url: string | URL): void => {
  applyUrl(toUrl(url, "http://localhost"), false, "replace")
}

export function resetKitMocks(initialUrl = DEFAULT_URL): void {
  setTestUrl(initialUrl)
  gotoCalls.length = 0
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    applyUrl(new SvelteURL(window.location.href))
  })
}
