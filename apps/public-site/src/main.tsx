import { StrictMode } from "react"
import { flushSync } from "react-dom"
import { createRoot, hydrateRoot } from "react-dom/client"
// Self-hosted variable Roboto (DHCW digital interface font), every subset (Welsh ŵ and
// ŷ are in latin-ext), each fetched only when a page uses it. Bundled into the build so
// no third-party font service is called.
import "@fontsource-variable/roboto"
import roadmapsUrl from "virtual:roadmaps-url"
import "./index.css"
import { App } from "./app.tsx"
import { LanguageProvider } from "./components/language-provider"
import { resolveLanguage } from "./i18n"
import { loadRoadmaps } from "./lib/roadmaps"
import {
  orgFilterFromSearch,
  pathFor,
  routeFromPath,
  viewFromSearch,
} from "./lib/router"

const rootElement = document.getElementById("root")

if (!rootElement) {
  throw new Error("Root element #root was not found in the document.")
}

interface PendingLink {
  key: string
  index: number
}

interface PendingInteraction {
  query: string
  searchFocused: boolean
  start: number | null
  end: number | null
  focusedLink: PendingLink | null
}

/** Link identity ignoring query params, which filtered client renders add to prerendered hrefs. */
function linkKey(anchor: HTMLAnchorElement): string {
  const url = new URL(anchor.href)
  return `${url.origin}${url.pathname}${url.hash}`
}

function matchingLinks(container: HTMLElement, key: string) {
  return [...container.querySelectorAll<HTMLAnchorElement>("a[href]")].filter(
    (anchor) => linkKey(anchor) === key,
  )
}

/** Captures any search input or link focus on prerendered markup during snapshot load. */
function capturePendingInteraction(container: HTMLElement): PendingInteraction {
  const input = container.querySelector<HTMLInputElement>(
    'input[type="search"]',
  )
  const active = document.activeElement
  const searchFocused = input !== null && active === input
  let focusedLink: PendingLink | null = null
  if (active instanceof HTMLAnchorElement && container.contains(active)) {
    const key = linkKey(active)
    focusedLink = { key, index: matchingLinks(container, key).indexOf(active) }
  }
  return {
    query: input?.value ?? "",
    searchFocused,
    start: searchFocused ? input.selectionStart : null,
    end: searchFocused ? input.selectionEnd : null,
    focusedLink,
  }
}

function restorePendingInteraction(
  container: HTMLElement,
  pending: PendingInteraction,
): boolean {
  if (pending.searchFocused) {
    const input = container.querySelector<HTMLInputElement>(
      'input[type="search"]',
    )
    if (!input) return false
    input.focus()
    if (pending.start !== null && pending.end !== null) {
      input.setSelectionRange(pending.start, pending.end)
    }
    return true
  }
  if (pending.focusedLink === null) return false
  const same = matchingLinks(container, pending.focusedLink.key)
  const link = same[pending.focusedLink.index] ?? same[0]
  if (!link) return false
  link.focus()
  return true
}

async function boot(container: HTMLElement) {
  const route = routeFromPath(window.location.pathname)
  if (route.lang === null && route.slug === null) {
    const { search, hash } = window.location
    window.location.replace(
      `${pathFor(resolveLanguage(), null)}${search}${hash}`,
    )
    return
  }

  try {
    await loadRoadmaps(roadmapsUrl)
  } catch (error) {
    // Keep the prerendered HTML intact if the snapshot cannot be fetched.
    console.error(error)
    return
  }

  const pending = capturePendingInteraction(container)
  const app = (
    <StrictMode>
      <LanguageProvider>
        <App initialQuery={pending.query} />
      </LanguageProvider>
    </StrictMode>
  )

  // The build prerenders each page in each language (scripts/prerender.ts).
  // Reuse that HTML only when the first render will match it exactly; roadmap
  // pages are always prerendered as cards, and every page without a filter or search.
  const { lang, slug } = container.dataset
  const { search, hash } = window.location
  if (
    lang === route.lang &&
    slug === (route.slug ?? "") &&
    (route.slug === null || viewFromSearch(search) === "cards") &&
    orgFilterFromSearch(search).org === null &&
    pending.query === ""
  ) {
    hydrateRoot(container, app)
  } else {
    // The browser's own fragment scroll can run before this render adds the target.
    // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- the target must exist before scrolling
    flushSync(() => {
      createRoot(container).render(app)
    })
    const keptFocus = restorePendingInteraction(container, pending)
    if (!keptFocus && hash.length > 1) {
      // Instant, like the browser's own jump; the page's smooth scrolling would animate from the top.
      document
        .getElementById(hash.slice(1))
        ?.scrollIntoView({ behavior: "instant" })
    }
  }
}

void boot(rootElement)
