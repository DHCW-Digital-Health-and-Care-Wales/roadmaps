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

async function boot(container: HTMLElement) {
  const initialRoute = routeFromPath(window.location.pathname)
  if (initialRoute.lang === null && initialRoute.slug === null) {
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

  const app = (
    <StrictMode>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </StrictMode>
  )

  // The build prerenders each page in each language (scripts/prerender.ts).
  // Reuse that HTML only when the first render will match it exactly; roadmap
  // pages are always prerendered as cards, and every page without a filter.
  const route = routeFromPath(window.location.pathname)
  const { lang, slug } = container.dataset
  const { search, hash } = window.location
  if (
    lang === route.lang &&
    slug === (route.slug ?? "") &&
    (route.slug === null || viewFromSearch(search) === "cards") &&
    orgFilterFromSearch(search).org === null
  ) {
    hydrateRoot(container, app)
  } else {
    // The browser's own fragment scroll can run before this render adds the target.
    // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- the target must exist before scrolling
    flushSync(() => {
      createRoot(container).render(app)
    })
    if (hash.length > 1) {
      // Instant, like the browser's own jump; the page's smooth scrolling would animate from the top.
      document
        .getElementById(hash.slice(1))
        ?.scrollIntoView({ behavior: "instant" })
    }
  }
}

await boot(rootElement)
