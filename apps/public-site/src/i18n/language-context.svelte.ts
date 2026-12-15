import { createContext } from "svelte"
import type { Route } from "../lib/router"
import { provideSiteState } from "../lib/router.svelte"
import type { Localised } from "../lib/types"
import { defaultLanguage, type Language } from "./languages"
import {
  localise,
  localiseMarked,
  resolveMarked,
  type ResolvedText,
} from "./localised"
import type { SentencePart } from "./sentence"
import { catalogues, type Strings } from "./strings"

export interface LanguageContextValue {
  /** The page's language, from its URL. */
  readonly lang: Language
  readonly route: Route
  /** The site's text in the page's language. */
  readonly strings: Strings
  /** Content in the page's language, with `lang` set only on English fallback. */
  resolve(value: Localised): ResolvedText
  /** Content in the page's language as plain text, for attributes or titles. */
  localise(value: Localised): string
  /** Content in the page's language as a `SentencePart`, marking English fallback. */
  localiseMarked(value: Localised): SentencePart
}

const [getLanguageContext, setLanguageContextInternal, hasLanguageContext] =
  createContext<LanguageContextValue>()

/**
 * Builds a reactive language context value from a route getter so templates and
 * `$derived` expressions reading `ctx.lang`, `ctx.route`, `ctx.strings` or
 * `ctx.resolve(value)` stay reactive across client-side language switches.
 */
function createLanguageContext(getRoute: () => Route): LanguageContextValue {
  const lang = $derived(getRoute().lang ?? defaultLanguage)
  const strings = $derived(catalogues[lang])

  return {
    get lang() {
      return lang
    },
    get route() {
      return getRoute()
    },
    get strings() {
      return strings
    },
    resolve(value: Localised): ResolvedText {
      return resolveMarked(value, lang)
    },
    localise(value: Localised): string {
      return localise(value, lang)
    },
    localiseMarked(value: Localised): SentencePart {
      return localiseMarked(value, lang)
    },
  }
}

/**
 * Provides the reactive site state and language context for the current
 * component subtree (derived from the current SvelteKit route, or
 * `getOverrideRoute` when supplied), and keeps `document.documentElement.lang`
 * in sync in the browser.
 */
export function provideLanguage(
  getOverrideRoute?: () => Route | undefined,
): LanguageContextValue {
  const site = provideSiteState(getOverrideRoute)
  const language = setLanguageContextInternal(
    createLanguageContext(() => site.route),
  )

  $effect(() => {
    document.documentElement.lang = language.lang
  })

  return language
}

/** The page's reactive language context, from `provideLanguage()`. */
export function useLanguage(): LanguageContextValue {
  if (!hasLanguageContext()) {
    throw new Error("useLanguage must be used within a provideLanguage subtree")
  }
  return getLanguageContext()
}

/**
 * The site's text in the page's language, read by property: `strings.site.backToTop`.
 * Reads through the reactive language context on every property access, so templates
 * and `$derived` expressions update automatically across language switches.
 */
export function useStrings(): Strings {
  const context = useLanguage()
  return new Proxy(catalogues[defaultLanguage], {
    get(_target, property): unknown {
      return Reflect.get(context.strings, property)
    },
    has(_target, property) {
      return Reflect.has(context.strings, property)
    },
    ownKeys() {
      return Reflect.ownKeys(context.strings)
    },
    getOwnPropertyDescriptor(_target, property) {
      return Reflect.getOwnPropertyDescriptor(context.strings, property)
    },
  })
}
