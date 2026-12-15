import { render, type RenderResult } from "@testing-library/svelte"
import type { Component } from "svelte"
import type { Language } from "../i18n"
import type { Route } from "../lib/router"
import { resetRouterState } from "../lib/router.svelte"
import { resetKitMocks, setTestUrl } from "./kit-mocks.svelte"
import WithLanguage from "./with-language.svelte"

export interface RenderWithLanguageOptions<
  Props extends Record<string, unknown>,
> {
  /** Props forwarded to the rendered component. */
  props?: Props | undefined
  /** Full or path-only URL loaded into the SvelteKit mock (defaults to `/product-roadmaps/${lang ?? "en"}/`). */
  url?: string | undefined
  /** Convenience shorthand language when `url` is not specified. */
  lang?: Language | undefined
  /** Explicit route override passed to `provideLanguage()`. */
  serverRoute?: Route | undefined
}

/**
 * Renders a Svelte component in a `provideLanguage()` test host at a configured
 * URL, resetting optimistic router state and syncing `$app/state` + `window.location`.
 */
export function renderWithLanguage<
  Props extends Record<string, unknown> = Record<string, never>,
>(
  component: Component<Props>,
  options: RenderWithLanguageOptions<Props> = {},
): RenderResult<typeof WithLanguage> {
  const url = options.url ?? `/product-roadmaps/${options.lang ?? "en"}/`
  resetRouterState()
  setTestUrl(url)
  return render(WithLanguage, {
    props: {
      component,
      props: options.props,
      serverRoute: options.serverRoute,
    },
  })
}

/** Resets `$app/*` mocks and optimistic router state between tests. */
export function resetTestNavigation(initialUrl?: string): void {
  resetRouterState()
  resetKitMocks(initialUrl)
}
