import { onDestroy } from "svelte"
import { SvelteURL } from "svelte/reactivity"
import { vi } from "vitest"

const DEFAULT_URL = "http://localhost/#/"

interface GotoOptions {
  replace?: boolean
  shallow?: boolean
  reset?: boolean
  state?: Record<string, unknown>
}

type BeforeNavigateCallback = (navigation: {
  readonly type: "goto"
  readonly to: { readonly url: URL }
  readonly willUnload: false
}) => void

function toHashUrl(input: string | URL): SvelteURL {
  if (input instanceof URL) {
    return input.hash.startsWith("#/")
      ? new SvelteURL(input.href)
      : new SvelteURL(`/#${input.pathname || "/"}${input.search}`, input.origin)
  }
  if (input === "" || input === "#") return new SvelteURL(DEFAULT_URL)
  if (input.startsWith("#/")) return new SvelteURL(`/${input}`, page.url.origin)
  if (input.startsWith("/")) return new SvelteURL(`/#${input}`, page.url.origin)
  return toHashUrl(new URL(input, page.url))
}

// `$app/paths` (hash router mode: `resolve()` returns `#/...`).
export const asset = (file: string): string => `/${file.replace(/^\/+/, "")}`

function defaultMatch(): Promise<null> {
  return Promise.resolve(null)
}

export const match = vi.fn(defaultMatch)

export function resolve(
  route: string,
  params?: Record<string, string>,
): string {
  if (!route.startsWith("/")) return `#/${route}`
  const path = route
    .split("/")
    .filter((seg) => !(seg.startsWith("(") && seg.endsWith(")")))
    .map((seg) =>
      seg.replace(/\[([^\]]+)\]/g, (_, name: string) =>
        params?.[name] === undefined ? "" : encodeURIComponent(params[name]),
      ),
    )
    .join("/")
  return `#${path.startsWith("/") ? path : `/${path}`}`
}

// `$app/state`
const initialPage = () => ({
  url: new SvelteURL(DEFAULT_URL) as URL,
  params: {} as Record<string, string>,
  route: { id: null as string | null },
  status: 200,
  error: null as { message: string } | null,
  data: {} as Record<string, unknown>,
  state: {} as Record<string, unknown>,
})

export const page = $state(initialPage())

// `$app/navigation`
export const gotoCalls: {
  readonly url: string
  readonly options: GotoOptions | undefined
}[] = []
export const refreshAll = vi.fn(() => Promise.resolve())

const beforeListeners: BeforeNavigateCallback[] = []

export function beforeNavigate(callback: BeforeNavigateCallback): void {
  beforeListeners.push(callback)
  try {
    onDestroy(() => {
      const i = beforeListeners.indexOf(callback)
      if (i !== -1) beforeListeners.splice(i, 1)
    })
  } catch {
    // Registered outside component init; cleared in `resetKitTestState()`.
  }
}

function defaultGoto(url: string | URL, options?: GotoOptions): Promise<void> {
  const nextUrl = toHashUrl(url)
  for (const listener of [...beforeListeners]) {
    listener({ type: "goto", to: { url: nextUrl }, willUnload: false })
  }
  gotoCalls.push({ url: typeof url === "string" ? url : url.href, options })
  page.url = nextUrl
  if (options?.state !== undefined) page.state = options.state
  else if (!options?.shallow) page.state = {}
  return Promise.resolve()
}

export const goto = vi.fn(defaultGoto)

export function setMockPage(
  next: Partial<Omit<typeof page, "url"> & { url: URL | string }>,
): void {
  const { url, ...rest } = next
  Object.assign(page, rest, url !== undefined ? { url: toHashUrl(url) } : {})
}

export function resetKitTestState(): void {
  Object.assign(page, initialPage())
  gotoCalls.length = 0
  match.mockReset()
  match.mockImplementation(defaultMatch)
  goto.mockReset()
  goto.mockImplementation(defaultGoto)
  refreshAll.mockClear()
  beforeListeners.length = 0
  if (
    typeof window !== "undefined" &&
    (window.location.hash !== "" || window.history.state !== null)
  ) {
    window.history.replaceState(null, "", "/")
  }
}
