import type { i18n, TFunction } from "i18next"
import { createContext } from "svelte"
import { createSubscriber } from "svelte/reactivity"

import { defaultLanguage, isLanguage, type Language } from "./languages"

/** Reactive translation handle exposed by `useTranslation()`. */
export interface SvelteTranslation {
  /** The underlying `i18next` instance (call `i18n.changeLanguage(...)` on it). */
  readonly i18n: i18n
  /** The active UI language; reading it subscribes reactively to language changes. */
  readonly language: Language
  /**
   * Translates a typed catalogue key; calling it inside a template, `$derived` or
   * `$effect` subscribes reactively to `languageChanged`.
   */
  readonly t: TFunction
}

const [getI18nBridge, setI18nBridge] = createContext<SvelteTranslation>()

function createSvelteTranslation(instance: i18n): SvelteTranslation {
  const subscribe = createSubscriber((update) => {
    instance.on("languageChanged", update)
    return () => {
      instance.off("languageChanged", update)
    }
  })

  const invokeT = instance.t.bind(instance) as unknown as (
    ...args: readonly unknown[]
  ) => unknown

  const t = ((...args: readonly unknown[]) => {
    subscribe()
    return invokeT(...args)
  }) as unknown as TFunction

  return {
    i18n: instance,
    get language(): Language {
      subscribe()
      return isLanguage(instance.resolvedLanguage)
        ? instance.resolvedLanguage
        : defaultLanguage
    },
    t,
  }
}

/**
 * Provides an `i18next` instance to descendant components via Svelte context.
 * Call during component initialisation (e.g. in `AppProviders` or `test-i18n-host.svelte`).
 */
export function setI18nContext(instance: i18n): SvelteTranslation {
  return setI18nBridge(createSvelteTranslation(instance))
}

/**
 * Reads the reactive translation bridge (`{ i18n, language, t }`) from context.
 * Must be called during component initialisation inside a tree with `setI18nContext`.
 */
export function useTranslation(): SvelteTranslation {
  return getI18nBridge()
}

/**
 * Returns the underlying `i18next` instance from context.
 * Must be called during component initialisation inside a tree with `setI18nContext`.
 */
export function useI18n(): i18n {
  return getI18nBridge().i18n
}
