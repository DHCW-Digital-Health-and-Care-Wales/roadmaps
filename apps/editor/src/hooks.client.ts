import { initBrowserRuntime } from "./app/runtime"

/**
 * SvelteKit 3 client startup hook: runs once before the router parses `location.href` or
 * loads any route, stripping any invitation token from the fragment and composing the
 * app's singleton services (`initBrowserRuntime`).
 */
export function init(): void {
  initBrowserRuntime()
}
