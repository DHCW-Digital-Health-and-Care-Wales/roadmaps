import type { Handle } from "@sveltejs/kit/hooks"
import { defaultLanguage } from "./i18n"
import { routeFromPath } from "./lib/router"

/**
 * Replaces the `%lang%` placeholder in `src/app.html` with the route's
 * language (`cy` or `en`), falling back to `defaultLanguage` for the site root
 * and `404.html`.
 */
export const handle: Handle = ({ event, resolve }) => {
  const lang = routeFromPath(event.url.pathname).lang ?? defaultLanguage
  return resolve(event, {
    transformPageChunk: ({ html }) => html.replace("%lang%", lang),
  })
}
