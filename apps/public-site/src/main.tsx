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

interface PendingSearch {
  query: string
  focused: boolean
  start: number | null
  end: number | null
}

/** Captures any query or focus entered into the prerendered search box during load. */
function capturePendingSearch(container: HTMLElement): PendingSearch {
  const input = container.querySelector<HTMLInputElement>(
    'input[type="search"]',
  )
  if (!input) return { query: "", focused: false, start: null, end: null }
  const focused = document.activeElement === input
  return {
    query: input.value,
    focused,
    start: focused ? input.selectionStart : null,
    end: focused ? input.selectionEnd : null,
  }
}

function restorePendingSearch(container: HTMLElement, pending: PendingSearch) {
  if (!pending.focused) return
  const input = container.querySelector<HTMLInputElement>(
    'input[type="search"]',
  )
  if (!input) return
  input.focus({ preventScroll: true })
  if (pending.start !== null && pending.end !== null) {
    input.setSelectionRange(pending.start, pending.end)
  }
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

  const pendingSearch = capturePendingSearch(container)
  const app = (
    <StrictMode>
      <LanguageProvider>
        <App initialQuery={pendingSearch.query} />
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
    pendingSearch.query === ""
  ) {
    hydrateRoot(container, app)
  } else {
    // The browser's own fragment scroll can run before this render adds the target.
    // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- the target must exist before scrolling
    flushSync(() => {
      createRoot(container).render(app)
    })
    restorePendingSearch(container, pendingSearch)
    if (!pendingSearch.focused && hash.length > 1) {
      // Instant, like the browser's own jump; the page's smooth scrolling would animate from the top.
      document
        .getElementById(hash.slice(1))
        ?.scrollIntoView({ behavior: "instant" })
    }
  }
}

// Top-level await keeps `DOMContentLoaded` and `load` after hydration and filtered
// renders settle, while module deferral still lets prerendered HTML paint first.
await boot(rootElement)
